/**
 * PDF text extraction using pdfjs-dist (legacy build) with Tesseract OCR fallback.
 */

import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf";
// Vite asset URL import — bundles worker alongside the app
import pdfWorkerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.js?url";

import { runOcr } from "../ocr/tesseractWorker";

type PdfJs = typeof pdfjsLib;
type PDFDocumentProxy = Awaited<ReturnType<PdfJs["getDocument"]>["promise"]>;

let workerConfigured = false;
function ensureWorker(): void {
  if (workerConfigured) return;
  try {
    (pdfjsLib as unknown as { GlobalWorkerOptions: { workerSrc: string } })
      .GlobalWorkerOptions.workerSrc = pdfWorkerUrl as unknown as string;
  } catch (err) {
    console.warn("[pdfExtractor] worker configuration failed:", err);
  }
  workerConfigured = true;
}

async function loadDocument(file: Blob | File): Promise<PDFDocumentProxy> {
  ensureWorker();
  const arrayBuffer = await file.arrayBuffer();
  const data = new Uint8Array(arrayBuffer);
  const loadingTask = pdfjsLib.getDocument({
    data,
    useSystemFonts: true,
    disableFontFace: true,
    isEvalSupported: false,
  });
  return loadingTask.promise;
}

function fileLabel(file: Blob | File): string {
  return "name" in file && typeof (file as File).name === "string"
    ? (file as File).name
    : "blob.pdf";
}

export type PdfProgress = (info: { stage: "text" | "ocr"; current: number; total: number }) => void;
export type ShouldCancel = () => boolean;

/**
 * Extract text from a PDF. Prefers the text layer; if empty, falls back to OCR.
 */
export async function extractPdfText(
  file: Blob | File,
  onProgress?: PdfProgress,
  shouldCancel?: ShouldCancel,
): Promise<string> {
  let doc: PDFDocumentProxy;
  try {
    doc = await loadDocument(file);
  } catch (err) {
    console.error("[pdfExtractor] load failed:", err);
    return `[PDF] ${fileLabel(file)} (load failed)`;
  }

  try {
    const pages: string[] = [];
    const maxPages = Math.min(doc.numPages, 200);

    for (let i = 1; i <= maxPages; i++) {
      if (shouldCancel?.()) break;
      try {
        onProgress?.({ stage: "text", current: i, total: maxPages });
        const page = await doc.getPage(i);
        const content = await page.getTextContent();
        const text = content.items
          .map((item) => ("str" in item ? (item as { str: string }).str : ""))
          .join(" ")
          .trim();
        if (text) pages.push(text);
        page.cleanup();
      } catch (pageErr) {
        console.warn(`[pdfExtractor] page ${i} text failed:`, pageErr);
      }
    }

    if (pages.length > 0) {
      doc.destroy();
      return pages.join("\n\n");
    }

    console.info(
      `[pdfExtractor] No text layer in ${fileLabel(file)}, falling back to OCR`,
    );
    const ocrText = await ocrDocument(doc, 15, onProgress, shouldCancel);
    doc.destroy();
    return (
      ocrText ||
      `[PDF] ${fileLabel(file)} - ${maxPages} pages (image-only, OCR produced no text)`
    );
  } catch (err) {
    try {
      doc.destroy();
    } catch {
      /* ignore */
    }
    console.error("[pdfExtractor] extraction failed:", err);
    return `[PDF] ${fileLabel(file)} (extraction failed: ${
      err instanceof Error ? err.message : String(err)
    })`;
  }
}

/**
 * Render each PDF page to canvas and run Tesseract OCR.
 */
export async function extractPdfViaOcr(
  file: Blob | File,
  maxPages = 30,
): Promise<string> {
  let doc: PDFDocumentProxy;
  try {
    doc = await loadDocument(file);
  } catch (err) {
    console.error("[pdfExtractor] OCR load failed:", err);
    return "";
  }
  try {
    return await ocrDocument(doc, maxPages);
  } finally {
    try {
      doc.destroy();
    } catch {
      /* ignore */
    }
  }
}

async function ocrDocument(
  doc: PDFDocumentProxy,
  maxPages: number,
  onProgress?: PdfProgress,
  shouldCancel?: ShouldCancel,
): Promise<string> {
  const limit = Math.min(doc.numPages, Math.max(1, maxPages));
  const out: string[] = [];

  for (let i = 1; i <= limit; i++) {
    if (shouldCancel?.()) {
      console.info("[pdfExtractor] OCR cancelled at page", i);
      break;
    }
    try {
      console.info(`[pdfExtractor] OCR rendering page ${i}/${limit}`);
      onProgress?.({ stage: "ocr", current: i, total: limit });
      const page = await doc.getPage(i);
      // 1.5x scale — 속도/정확도 절충 (2.0보다 약 30% 빠름)
      const viewport = page.getViewport({ scale: 1.5 });
      const canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        page.cleanup();
        continue;
      }

      await page.render({
        canvasContext: ctx,
        viewport,
        canvas,
      } as Parameters<typeof page.render>[0]).promise;

      const blob: Blob | null = await new Promise((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/png"),
      );
      page.cleanup();
      if (!blob) continue;

      const text = await runOcr(blob);
      if (text) out.push(`# Page ${i}\n\n${text}`);
    } catch (err) {
      console.warn(`[pdfExtractor] OCR page ${i} failed:`, err);
    }
  }

  return out.join("\n\n");
}
