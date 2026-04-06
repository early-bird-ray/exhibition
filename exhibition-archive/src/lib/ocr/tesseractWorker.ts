/**
 * Shared Tesseract.js worker for browser-side OCR.
 * Lazily initialized and reused across calls (kor+eng).
 */

import { createWorker, type Worker } from "tesseract.js";

type OcrInput = Blob | File | string;
type ProgressFn = (pct: number) => void;

let workerPromise: Promise<Worker> | null = null;
let currentProgress: ProgressFn | null = null;

async function getWorker(): Promise<Worker> {
  if (!workerPromise) {
    workerPromise = (async () => {
      const worker = await createWorker("kor+eng", 1, {
        logger: (info: { status: string; progress: number }) => {
          if (info.status === "recognizing text" && currentProgress) {
            try {
              currentProgress(info.progress);
            } catch {
              /* ignore */
            }
          }
        },
      });
      return worker;
    })();
  }
  return workerPromise;
}

/**
 * Run OCR on a Blob/File/image URL and return recognized text.
 */
export async function runOcr(
  input: OcrInput,
  onProgress?: ProgressFn,
): Promise<string> {
  try {
    const worker = await getWorker();
    currentProgress = onProgress ?? null;
    const result = await worker.recognize(input as Parameters<Worker["recognize"]>[0]);
    currentProgress = null;
    return result.data.text.trim();
  } catch (err) {
    currentProgress = null;
    console.error("[tesseractWorker] OCR failed:", err);
    return "";
  }
}

/**
 * Terminate the shared worker and release resources.
 */
export async function terminateOcrWorker(): Promise<void> {
  if (!workerPromise) return;
  try {
    const worker = await workerPromise;
    await worker.terminate();
  } catch (err) {
    console.warn("[tesseractWorker] terminate failed:", err);
  } finally {
    workerPromise = null;
    currentProgress = null;
  }
}
