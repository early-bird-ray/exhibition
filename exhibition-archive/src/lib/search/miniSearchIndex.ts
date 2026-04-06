/**
 * miniSearchIndex.ts
 *
 * Client-side full-text search over MaterialRecord rows using MiniSearch.
 * Builds a single lazy module-level index loaded from IndexedDB.
 */

import MiniSearch, { type SearchOptions } from "minisearch";
import { idbGetAll } from "../db/idb";

type EaArchive = NonNullable<Window["eaArchive"]>;
type MaterialRecord = Awaited<ReturnType<EaArchive["getMaterials"]>>[number];

const SEARCH_FIELDS = [
  "fileName",
  "extractedText",
  "aiMarkdown",
  "tags",
  "eventNames",
  "companyNames",
];

const STORE_FIELDS = ["id"];

function tokenize(s: string): string[] {
  return (s || "").split(/[\s\W]+/).filter(Boolean);
}

function extractField(doc: any, fieldName: string): string {
  const v = doc?.[fieldName];
  if (v == null) return "";
  if (Array.isArray(v)) return v.filter(Boolean).join(" ");
  if (typeof v === "string") return v;
  return String(v);
}

const DEFAULT_SEARCH_OPTIONS: SearchOptions = {
  prefix: true,
  fuzzy: 0.2,
  combineWith: "AND",
};

let cachedIndex: MiniSearch | null = null;
let buildPromise: Promise<MiniSearch> | null = null;

export function buildIndex(materials: MaterialRecord[]): MiniSearch {
  const mini = new MiniSearch({
    idField: "id",
    fields: SEARCH_FIELDS,
    storeFields: STORE_FIELDS,
    tokenize,
    extractField,
    searchOptions: DEFAULT_SEARCH_OPTIONS,
  });
  mini.addAll(materials as any[]);
  return mini;
}

export async function getOrBuildIndex(): Promise<MiniSearch> {
  if (cachedIndex) return cachedIndex;
  if (buildPromise) return buildPromise;
  buildPromise = (async () => {
    const materials = await idbGetAll<MaterialRecord>("materials");
    const mini = buildIndex(materials);
    cachedIndex = mini;
    buildPromise = null;
    return mini;
  })();
  return buildPromise;
}

export function addToIndex(material: MaterialRecord): void {
  if (!cachedIndex) return;
  try {
    if (cachedIndex.has((material as any).id)) {
      cachedIndex.replace(material as any);
    } else {
      cachedIndex.add(material as any);
    }
  } catch {
    /* ignore */
  }
}

export function updateInIndex(material: MaterialRecord): void {
  if (!cachedIndex) return;
  try {
    if (cachedIndex.has((material as any).id)) {
      cachedIndex.replace(material as any);
    } else {
      cachedIndex.add(material as any);
    }
  } catch {
    /* ignore */
  }
}

export function removeFromIndex(id: string): void {
  if (!cachedIndex) return;
  try {
    if (cachedIndex.has(id)) {
      cachedIndex.discard(id);
    }
  } catch {
    /* ignore */
  }
}

export function invalidateIndex(): void {
  cachedIndex = null;
  buildPromise = null;
}

export async function searchMaterials(
  query: string,
  options?: SearchOptions,
): Promise<{ id: string; score: number }[]> {
  const q = (query || "").trim();
  if (!q) return [];
  const mini = await getOrBuildIndex();
  const results = mini.search(q, { ...DEFAULT_SEARCH_OPTIONS, ...(options || {}) });
  return results.map((r) => ({ id: String(r.id), score: r.score }));
}
