/**
 * idb.ts — IndexedDB wrapper for the web/PWA build.
 *
 * Uses the `idb` package to provide a typed, promise-based interface over
 * a single application database (`exhibition-archive`).
 */

import { openDB, type IDBPDatabase } from "idb";

export const DB_NAME = "exhibition-archive";
export const DB_VERSION = 1;

export type StoreName =
  | "materials"
  | "blobs"
  | "savedMd"
  | "meta"
  | "searchIndex";

export interface BlobRecord {
  id: string;
  blob: Blob;
  mimeType: string;
  fileName: string;
}

export interface MetaRecord {
  key: string;
  value: any;
}

export interface SearchIndexRecord {
  key: string;
  value: any;
}

let dbPromise: Promise<IDBPDatabase> | null = null;

export function getDB(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains("materials")) {
          db.createObjectStore("materials", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("blobs")) {
          db.createObjectStore("blobs", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("savedMd")) {
          db.createObjectStore("savedMd", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("meta")) {
          db.createObjectStore("meta", { keyPath: "key" });
        }
        if (!db.objectStoreNames.contains("searchIndex")) {
          db.createObjectStore("searchIndex", { keyPath: "key" });
        }
      },
    });
  }
  return dbPromise;
}

export async function idbGet<T = any>(
  store: StoreName,
  key: IDBValidKey,
): Promise<T | undefined> {
  const db = await getDB();
  return (await db.get(store, key)) as T | undefined;
}

export async function idbPut<T = any>(store: StoreName, value: T): Promise<void> {
  const db = await getDB();
  await db.put(store, value as any);
}

export async function idbDelete(
  store: StoreName,
  key: IDBValidKey,
): Promise<void> {
  const db = await getDB();
  await db.delete(store, key);
}

export async function idbGetAll<T = any>(store: StoreName): Promise<T[]> {
  const db = await getDB();
  return (await db.getAll(store)) as T[];
}

export async function idbClear(store: StoreName): Promise<void> {
  const db = await getDB();
  await db.clear(store);
}

// ── meta store convenience (key/value) ─────────────────────────────────────

export async function metaGet<T = any>(key: string): Promise<T | undefined> {
  const rec = await idbGet<MetaRecord>("meta", key);
  return rec?.value as T | undefined;
}

export async function metaSet(key: string, value: any): Promise<void> {
  await idbPut<MetaRecord>("meta", { key, value });
}

export async function metaDelete(key: string): Promise<void> {
  await idbDelete("meta", key);
}
