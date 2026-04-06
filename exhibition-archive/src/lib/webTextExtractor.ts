/**
 * Browser-side text extraction for images (OCR) and PDFs.
 * Uses Tesseract.js and pdfjs-dist which are already project dependencies.
 */

import Tesseract from "tesseract.js";

const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".bmp", ".tiff", ".tif", ".webp"]);
const PDF_EXTS = new Set([".pdf"]);

export function isImageFile(ext: string): boolean {
  return IMAGE_EXTS.has(ext.toLowerCase());
}

export function isPdfFile(ext: string): boolean {
  return PDF_EXTS.has(ext.toLowerCase());
}

/**
 * Extract text from an image file using Tesseract.js OCR.
 * Supports Korean + English.
 */
export async function extractImageText(
  file: File,
  onProgress?: (progress: number) => void,
): Promise<string> {
  try {
    const result = await Tesseract.recognize(file, "kor+eng", {
      logger: (info: { status: string; progress: number }) => {
        if (info.status === "recognizing text" && onProgress) {
          onProgress(info.progress);
        }
      },
    });
    return result.data.text.trim();
  } catch (err) {
    console.error("[webTextExtractor] OCR failed:", err);
    return "";
  }
}

/**
 * Lazily load and initialize pdfjs-dist with worker.
 * Uses dynamic import to avoid CJS/ESM conflicts at module load time.
 */
let pdfjsReady: Promise<typeof import("pdfjs-dist")> | null = null;

function getPdfJs(): Promise<typeof import("pdfjs-dist")> {
  if (!pdfjsReady) {
    pdfjsReady = (async () => {
      const pdfjsLib = await import("pdfjs-dist");

      // Try loading worker from public directory via Vite asset URL
      try {
        const workerModule = await import("pdfjs-dist/build/pdf.worker.min.js?url");
        pdfjsLib.GlobalWorkerOptions.workerSrc = workerModule.default;
      } catch {
        // Fallback: use local public file
        pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.js";
      }

      return pdfjsLib;
    })();
  }
  return pdfjsReady;
}

/**
 * Render each PDF page to a canvas and run Tesseract OCR.
 * Used as a fallback for image-only PDFs (no text layer).
 */
async function ocrPdfPages(
  doc: import("pdfjs-dist").PDFDocumentProxy,
  maxPages: number,
): Promise<string[]> {
  const results: string[] = [];
  const limit = Math.min(maxPages, 30); // cap OCR pages — slow operation

  for (let i = 1; i <= limit; i++) {
    try {
      const page = await doc.getPage(i);
      const viewport = page.getViewport({ scale: 2.0 }); // 2x for better OCR accuracy
      const canvas = document.createElement("canvas");
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        page.cleanup();
        continue;
      }

      await page.render({ canvasContext: ctx, viewport, canvas } as Parameters<typeof page.render>[0]).promise;

      const blob: Blob | null = await new Promise((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/png"),
      );
      page.cleanup();

      if (!blob) continue;

      const ocr = await Tesseract.recognize(blob, "kor+eng");
      const text = ocr.data.text.trim();
      if (text) results.push(`# Page ${i}\n\n${text}`);
    } catch (err) {
      console.warn(`[webTextExtractor] PDF OCR page ${i} failed:`, err);
    }
  }

  return results;
}

/**
 * Extract text from a PDF file using pdfjs-dist.
 * Handles large files and image-only PDFs gracefully.
 */
export async function extractPdfText(file: File): Promise<string> {
  let pdfjsLib: typeof import("pdfjs-dist");
  try {
    pdfjsLib = await getPdfJs();
  } catch (err) {
    console.error("[webTextExtractor] Failed to load pdfjs-dist:", err);
    return `[PDF] ${file.name} (pdfjs load failed)`;
  }

  try {
    const arrayBuffer = await file.arrayBuffer();
    const data = new Uint8Array(arrayBuffer);

    const loadingTask = pdfjsLib.getDocument({
      data,
      useSystemFonts: true,
      disableFontFace: true,
      isEvalSupported: false,
    });

    const doc = await loadingTask.promise;
    const pages: string[] = [];
    const maxPages = Math.min(doc.numPages, 200);

    for (let i = 1; i <= maxPages; i++) {
      try {
        const page = await doc.getPage(i);
        const content = await page.getTextContent();
        const text = content.items
          .map((item) => ("str" in item ? (item as { str: string }).str : ""))
          .join(" ");
        if (text.trim()) pages.push(text.trim());
        page.cleanup();
      } catch (pageErr) {
        console.warn(`[webTextExtractor] PDF page ${i} failed:`, pageErr);
      }
    }

    if (pages.length === 0) {
      // Image-only PDF: fall back to rendering each page and running Tesseract OCR
      console.info(`[webTextExtractor] No text layer in ${file.name}, falling back to OCR`);
      const ocrPages = await ocrPdfPages(doc, maxPages);
      doc.destroy();
      if (ocrPages.length > 0) return ocrPages.join("\n\n");
      return `[PDF] ${file.name} - ${doc.numPages} pages (image-only PDF, OCR produced no text)`;
    }

    doc.destroy();
    return pages.join("\n\n");
  } catch (err) {
    console.error("[webTextExtractor] PDF extraction failed:", err);

    // Last resort: try without worker
    try {
      pdfjsLib.GlobalWorkerOptions.workerSrc = "";
      pdfjsReady = null; // Reset so next attempt re-initializes

      const arrayBuffer = await file.arrayBuffer();
      const doc = await pdfjsLib.getDocument({
        data: new Uint8Array(arrayBuffer),
        isEvalSupported: false,
      }).promise;

      const pages: string[] = [];
      for (let i = 1; i <= Math.min(doc.numPages, 50); i++) {
        try {
          const page = await doc.getPage(i);
          const content = await page.getTextContent();
          const text = content.items
            .map((item) => ("str" in item ? (item as { str: string }).str : ""))
            .join(" ");
          if (text.trim()) pages.push(text.trim());
        } catch { /* skip page */ }
      }
      doc.destroy();

      if (pages.length > 0) return pages.join("\n\n");
      return `[PDF] ${file.name} (extraction failed)`;
    } catch (retryErr) {
      console.error("[webTextExtractor] PDF retry also failed:", retryErr);
      return `[PDF] ${file.name} (extraction failed: ${retryErr instanceof Error ? retryErr.message : String(retryErr)})`;
    }
  }
}

/**
 * Extract text from a file based on its extension.
 * Returns the extracted text and whether extraction was successful.
 */
export async function extractText(
  file: File,
  ext: string,
  onProgress?: (progress: number) => void,
): Promise<{ text: string; ocrDone: boolean }> {
  if (isPdfFile(ext)) {
    const text = await extractPdfText(file);
    const hasRealText = !!text && !text.startsWith("[PDF]");
    return { text, ocrDone: hasRealText };
  }
  if (isImageFile(ext)) {
    const text = await extractImageText(file, onProgress);
    return { text, ocrDone: !!text };
  }
  return { text: "", ocrDone: false };
}
