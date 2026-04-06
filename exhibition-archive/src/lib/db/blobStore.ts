/**
 * blobStore.ts — Binary storage backed by IndexedDB.
 *
 * Files picked by the user (camera / upload) are persisted here so that
 * they survive reloads. Material records only keep a blob id string in
 * their `filePath` field.
 */

import { idbGet, idbPut, idbDelete, type BlobRecord } from "./idb";

function genId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `blob-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

export async function saveBlob(file: File): Promise<string> {
  const id = genId();
  const record: BlobRecord = {
    id,
    blob: file,
    mimeType: file.type || "application/octet-stream",
    fileName: file.name,
  };
  await idbPut<BlobRecord>("blobs", record);
  return id;
}

export async function getBlobRecord(id: string): Promise<BlobRecord | null> {
  const rec = await idbGet<BlobRecord>("blobs", id);
  return rec ?? null;
}

/**
 * Returns an object URL for the blob. Caller is responsible for
 * `URL.revokeObjectURL` when it is no longer needed.
 */
export async function getBlobUrl(id: string): Promise<string | null> {
  const rec = await getBlobRecord(id);
  if (!rec) return null;
  return URL.createObjectURL(rec.blob);
}

export async function deleteBlob(id: string): Promise<void> {
  await idbDelete("blobs", id);
}

/** Reads blob as data URL and returns the base64 payload (without prefix). */
export async function getBlobAsBase64(id: string): Promise<string | null> {
  const rec = await getBlobRecord(id);
  if (!rec) return null;
  return await new Promise<string | null>((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result;
      if (typeof result !== "string") return resolve(null);
      const commaIdx = result.indexOf(",");
      resolve(commaIdx === -1 ? result : result.slice(commaIdx + 1));
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(rec.blob);
  });
}

export async function getBlobMimeType(id: string): Promise<string | null> {
  const rec = await getBlobRecord(id);
  return rec?.mimeType ?? null;
}
