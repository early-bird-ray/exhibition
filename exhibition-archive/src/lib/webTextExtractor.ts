/**
 * Browser-side text extraction for images (OCR) and PDFs.
 * Delegates to the shared Tesseract worker and pdfjs extractor.
 */

import { runOcr } from "./ocr/tesseractWorker";
import { extractPdfText as extractPdfTextImpl } from "./pdf/pdfExtractor";

const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".bmp", ".tiff", ".tif", ".webp"]);
const PDF_EXTS = new Set([".pdf"]);

export function isImageFile(ext: string): boolean {
  return IMAGE_EXTS.has(ext.toLowerCase());
}

export function isPdfFile(ext: string): boolean {
  return PDF_EXTS.has(ext.toLowerCase());
}

/**
 * Extract text from an image file using Tesseract.js OCR (kor+eng).
 */
export async function extractImageText(
  file: File | Blob,
  onProgress?: (progress: number) => void,
): Promise<string> {
  return runOcr(file, onProgress);
}

/**
 * Extract text from a PDF file. Text layer first, OCR fallback.
 */
export async function extractPdfText(
  file: File | Blob,
  onProgress?: (progress: number) => void,
  shouldCancel?: () => boolean,
): Promise<string> {
  return extractPdfTextImpl(
    file,
    (info) => {
      if (onProgress) onProgress(info.current / info.total);
    },
    shouldCancel,
  );
}

/**
 * Extract text from a file based on its extension.
 */
export async function extractText(
  file: File,
  ext: string,
  onProgress?: (progress: number) => void,
  shouldCancel?: () => boolean,
): Promise<{ text: string; ocrDone: boolean }> {
  if (isPdfFile(ext)) {
    const text = await extractPdfText(file, onProgress, shouldCancel);
    const hasRealText = !!text && !text.startsWith("[PDF]");
    return { text, ocrDone: hasRealText };
  }
  if (isImageFile(ext)) {
    const text = await extractImageText(file, onProgress);
    return { text, ocrDone: !!text };
  }
  return { text: "", ocrDone: false };
}
