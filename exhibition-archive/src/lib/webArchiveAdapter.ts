/**
 * webArchiveAdapter.ts
 *
 * Browser / PWA adapter for window.eaArchive.
 * Persistence is backed by IndexedDB (see ./db/idb.ts + ./db/blobStore.ts).
 * The public `window.eaArchive` façade is unchanged — only internals.
 */

// ── Type aliases derived from the global Window["eaArchive"] interface ─────────

type EaArchive = NonNullable<Window["eaArchive"]>;
type MaterialRecord = Awaited<ReturnType<EaArchive["getMaterials"]>>[number];
type ScanResult = Awaited<ReturnType<EaArchive["scanFolder"]>>;
type IndexProgress = Parameters<Parameters<EaArchive["onIndexProgress"]>[0]>[0];
type KmsStats = Awaited<ReturnType<EaArchive["getStats"]>>;
type SavedMdEntry = {
  id: string;
  aiMarkdown: string;
  category: string;
  originalMaterialId?: string;
  metadata?: Record<string, any>;
  createdAt: string;
  updatedAt: string;
};

import {
  idbGet,
  idbPut,
  idbDelete,
  idbGetAll,
  metaGet,
  metaSet,
} from "./db/idb";
import {
  saveBlob,
  getBlobRecord,
  getBlobUrl,
  deleteBlob,
  getBlobAsBase64,
} from "./db/blobStore";
import {
  searchMaterials as miniSearch,
  addToIndex,
  updateInIndex,
  removeFromIndex,
} from "./search/miniSearchIndex";

// ── Constants ──────────────────────────────────────────────────────────────────

const DEFAULT_PROJECT_FOLDER = "Mobile/IndexedDB";

const MIME_MAP: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".bmp": "image/bmp",
  ".tiff": "image/tiff",
  ".tif": "image/tiff",
  ".pdf": "application/pdf",
};

// ── Module-level state ─────────────────────────────────────────────────────────

const progressCallbacks = new Set<(data: IndexProgress) => void>();

// ── Utility helpers ────────────────────────────────────────────────────────────

function generateId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

function getExtension(name: string): string {
  const dotIdx = name.lastIndexOf(".");
  return dotIdx === -1 ? "" : name.slice(dotIdx).toLowerCase();
}

function classifyMaterialType(ext: string): string {
  if ([".jpg", ".jpeg", ".png", ".bmp", ".webp", ".tiff", ".tif"].includes(ext))
    return "image";
  if (ext === ".pdf") return "pdf";
  return "unknown";
}

function emitProgress(data: IndexProgress): void {
  for (const cb of progressCallbacks) {
    try {
      cb(data);
    } catch {
      /* ignore */
    }
  }
}

// ── Materials store helpers ────────────────────────────────────────────────────

async function loadMaterials(): Promise<MaterialRecord[]> {
  return await idbGetAll<MaterialRecord>("materials");
}

async function putMaterial(m: MaterialRecord): Promise<void> {
  await idbPut<MaterialRecord>("materials", m);
}

// ── Project folder (no-op on mobile) ───────────────────────────────────────────

async function getProjectFolder(): Promise<string> {
  const v = await metaGet<string>("projectFolder");
  return v || DEFAULT_PROJECT_FOLDER;
}

async function openProjectFolder(): Promise<boolean> {
  await metaSet("projectFolder", DEFAULT_PROJECT_FOLDER);
  return true;
}

async function selectProjectFolder(): Promise<string | null> {
  await metaSet("projectFolder", DEFAULT_PROJECT_FOLDER);
  return DEFAULT_PROJECT_FOLDER;
}

// ── Scan / index (stubs — camera/upload path is used instead) ──────────────────

async function scanFolder(_folderPath?: string): Promise<ScanResult> {
  return { files: [], totalCount: 0, newCount: 0, existingCount: 0 };
}

async function indexFile(
  filePath: string,
  _projectFolder?: string,
): Promise<MaterialRecord> {
  // On mobile, filePath is a blob id; just return the existing row if any.
  const existing = await idbGet<MaterialRecord>("materials", filePath);
  if (existing) return existing;
  const now = new Date().toISOString();
  const stub: MaterialRecord = {
    id: filePath || generateId(),
    filePath: filePath || "",
    relativePath: filePath || "",
    fileName: filePath || "",
    category: "etc",
    materialType: "unknown",
    extractedText: "",
    fileSize: 0,
    fileModified: now,
    ocrDone: false,
    tags: [],
    createdAt: now,
    updatedAt: now,
  };
  await putMaterial(stub);
  addToIndex(stub);
  return stub;
}

async function indexAllNew(
  _folderPath?: string,
): Promise<{ indexed: number; total: number }> {
  return { indexed: 0, total: 0 };
}

async function reindexFile(id: string): Promise<MaterialRecord | null> {
  const existing = await idbGet<MaterialRecord>("materials", id);
  if (!existing) return null;
  existing.updatedAt = new Date().toISOString();
  await putMaterial(existing);
  updateInIndex(existing);
  return existing;
}

// ── Picked files (file input / camera) ────────────────────────────────────────

/**
 * Registers a list of files (from camera/upload) as material records.
 * Text extraction is handled elsewhere (webTextExtractor) — this only
 * persists the blob and creates a row.
 */
export async function indexPickedFiles(
  files: File[],
): Promise<MaterialRecord[]> {
  const results: MaterialRecord[] = [];
  const total = files.length;
  let current = 0;

  for (const file of files) {
    current++;
    emitProgress({ current, total, fileName: file.name, done: false });

    try {
      const blobId = await saveBlob(file);
      const ext = getExtension(file.name);
      const now = new Date().toISOString();
      const record: MaterialRecord = {
        id: blobId,
        filePath: blobId,
        relativePath: file.name,
        fileName: file.name,
        category: "etc",
        materialType: classifyMaterialType(ext),
        extractedText: "",
        fileSize: file.size,
        fileModified: new Date(file.lastModified).toISOString(),
        ocrDone: false,
        tags: [],
        createdAt: now,
        updatedAt: now,
      };
      await putMaterial(record);
      addToIndex(record);
      results.push(record);
    } catch (err) {
      emitProgress({
        current,
        total,
        fileName: file.name,
        done: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  emitProgress({ current: total, total, fileName: "", done: true });
  return results;
}

/** Fallback file picker using hidden input element. */
function pickFilesViaInput(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.accept = ".jpg,.jpeg,.png,.bmp,.tiff,.tif,.webp,.pdf";
    input.onchange = () => {
      const files = input.files ? Array.from(input.files) : [];
      resolve(files);
    };
    (input as any).oncancel = () => resolve([]);
    input.click();
  });
}

/** window.eaArchive.indexPickedFiles — picks files then delegates. */
async function indexPickedFilesViaPicker(): Promise<{
  indexed: number;
  total: number;
}> {
  let files: File[] = [];
  try {
    files = await pickFilesViaInput();
  } catch {
    return { indexed: 0, total: 0 };
  }
  if (files.length === 0) return { indexed: 0, total: 0 };
  const registered = await indexPickedFiles(files);
  return { indexed: registered.length, total: files.length };
}

// ── Progress subscription ──────────────────────────────────────────────────────

function onIndexProgress(
  callback: (data: IndexProgress) => void,
): () => void {
  progressCallbacks.add(callback);
  return () => {
    progressCallbacks.delete(callback);
  };
}

// ── Materials queries ──────────────────────────────────────────────────────────

async function getMaterials(): Promise<MaterialRecord[]> {
  return loadMaterials();
}

async function searchMaterials(
  query?: string,
  _filters?: Record<string, string>,
): Promise<MaterialRecord[]> {
  if (!query || !query.trim()) return loadMaterials();
  const hits = await miniSearch(query);
  if (hits.length === 0) return [];
  const results: MaterialRecord[] = [];
  for (const h of hits) {
    const rec = await idbGet<MaterialRecord>("materials", h.id);
    if (rec) results.push(rec);
  }
  return results;
}

async function deleteMaterial(id: string): Promise<boolean> {
  const existing = await idbGet<MaterialRecord>("materials", id);
  if (!existing) return false;
  await idbDelete("materials", id);
  removeFromIndex(id);
  // filePath holds the blob id on mobile — remove the blob as well
  if (existing.filePath) {
    try {
      await deleteBlob(existing.filePath);
    } catch {
      /* ignore */
    }
  }
  return true;
}

async function updateMaterialAiMarkdown(
  id: string,
  aiMarkdown: string,
): Promise<MaterialRecord | null> {
  const existing = await idbGet<MaterialRecord>("materials", id);
  if (!existing) return null;
  const updated: MaterialRecord = {
    ...existing,
    aiMarkdown,
    updatedAt: new Date().toISOString(),
  };
  await putMaterial(updated);
  updateInIndex(updated);
  return updated;
}

async function updateMaterialExtractedText(
  id: string,
  text: string,
): Promise<{ success: boolean }> {
  const existing = await idbGet<MaterialRecord>("materials", id);
  if (!existing) return { success: false };
  const updated: MaterialRecord = {
    ...existing,
    extractedText: text,
    ocrDone: true,
    updatedAt: new Date().toISOString(),
  };
  await putMaterial(updated);
  updateInIndex(updated);
  return { success: true };
}

async function getStats(): Promise<KmsStats> {
  const materials = await loadMaterials();
  const byType: Record<string, number> = {};
  for (const m of materials) {
    byType[m.materialType] = (byType[m.materialType] || 0) + 1;
  }
  return {
    total: materials.length,
    indexed: materials.length,
    byType,
    updatedAt: new Date().toISOString(),
  };
}

// ── Image / blob readers ───────────────────────────────────────────────────────

async function readImageBase64(
  filePath: string,
): Promise<{ base64: string; mimeType: string; error: string | null }> {
  try {
    const rec = await getBlobRecord(filePath);
    if (!rec) {
      return { base64: "", mimeType: "", error: "파일을 찾을 수 없습니다." };
    }
    const base64 = await getBlobAsBase64(filePath);
    if (!base64) {
      return { base64: "", mimeType: "", error: "이미지 디코딩 실패." };
    }
    const ext = getExtension(rec.fileName);
    const mimeType = rec.mimeType || MIME_MAP[ext] || "image/png";
    return { base64, mimeType, error: null };
  } catch (e) {
    return {
      base64: "",
      mimeType: "",
      error: e instanceof Error ? e.message : "이미지 파일을 읽을 수 없습니다.",
    };
  }
}

type OpenFileResult = { ok: boolean; error?: string };

async function openFileWeb(filePath: string): Promise<OpenFileResult> {
  const id = (filePath || "").trim();
  if (!id) return { ok: false, error: "파일 경로가 없습니다." };
  try {
    const url = await getBlobUrl(id);
    if (!url) return { ok: false, error: "원본을 찾을 수 없습니다." };
    const newWin = window.open(url, "_blank", "noopener,noreferrer");
    if (!newWin) {
      const a = document.createElement("a");
      a.href = url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
    window.setTimeout(() => URL.revokeObjectURL(url), 180000);
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error:
        e instanceof Error ? e.message : "미리보기 URL을 만들 수 없습니다.",
    };
  }
}

// ── API keys ──────────────────────────────────────────────────────────────────

async function getApiKey(provider: string): Promise<string> {
  const p = (provider || "gemini").toLowerCase();
  const v = await metaGet<string>(`apiKey:${p}`);
  return v || "";
}

async function setApiKey(provider: string, apiKey: string): Promise<boolean> {
  const p = (provider || "").toLowerCase();
  if (!p) return false;
  const key = `apiKey:${p}`;
  if (apiKey && apiKey.trim()) {
    await metaSet(key, apiKey.trim());
  } else {
    await idbDelete("meta", key);
  }
  return true;
}

async function getAllApiKeys(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const id of ["gemini", "gpt", "claude"] as const) {
    const v = await metaGet<string>(`apiKey:${id}`);
    if (v) out[id.toUpperCase() + "_API_KEY"] = v;
  }
  return out;
}

// ── LLM proxy (direct fetch on mobile, no CORS wrapper) ────────────────────────

async function llmRequest(options: {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: any;
}): Promise<{ ok: boolean; status: number; data: any; error: string | null }> {
  try {
    // Anthropic API는 브라우저 직접 호출이 CORS로 막히므로 vite dev proxy로 우회
    let finalUrl = options.url;
    let finalHeaders = options.headers || {};
    if (finalUrl.startsWith("https://api.anthropic.com")) {
      finalUrl = finalUrl.replace("https://api.anthropic.com", "/api/anthropic");
      finalHeaders = {
        ...finalHeaders,
        "anthropic-dangerous-direct-browser-access": "true",
      };
    }
    const res = await fetch(finalUrl, {
      method: options.method || "POST",
      headers: finalHeaders,
      body:
        options.body == null
          ? undefined
          : typeof options.body === "string"
            ? options.body
            : JSON.stringify(options.body),
    });
    let data: any = null;
    const text = await res.text();
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    return {
      ok: res.ok,
      status: res.status,
      data,
      error: res.ok ? null : `HTTP ${res.status}`,
    };
  } catch (e) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

// ── Saved Markdown store ───────────────────────────────────────────────────────

const DEFAULT_CATEGORIES = [
  { id: "AI_IT", label: "AI/IT" },
  { id: "semiconductor", label: "반도체" },
  { id: "automotive", label: "자동차" },
  { id: "display", label: "디스플레이" },
  { id: "healthcare", label: "의료/건강" },
  { id: "manufacturing", label: "제조/스마트팩토리" },
  { id: "energy", label: "에너지" },
  { id: "robotics", label: "로봇/자율주행" },
  { id: "network", label: "네트워크/通信" },
  { id: "etc", label: "기타" },
];

async function savedMdInitFolders(): Promise<{
  success: boolean;
  baseFolder: string;
}> {
  return { success: true, baseFolder: "indexeddb://savedMd" };
}

async function savedMdSave(opts: {
  aiMarkdown: string;
  recommendedCategory: string;
  originalMaterialId?: string;
  metadata?: Record<string, any>;
}): Promise<{
  success: boolean;
  entryId: string;
  filePath: string;
  relativePath: string;
  category: string;
  error?: string;
}> {
  try {
    const id = generateId();
    const now = new Date().toISOString();
    const category = opts.recommendedCategory || "etc";
    const entry: SavedMdEntry = {
      id,
      aiMarkdown: opts.aiMarkdown,
      category,
      originalMaterialId: opts.originalMaterialId,
      metadata: opts.metadata,
      createdAt: now,
      updatedAt: now,
    };
    await idbPut<SavedMdEntry>("savedMd", entry);
    const relativePath = `${category}/${id}.md`;
    return {
      success: true,
      entryId: id,
      filePath: `indexeddb://savedMd/${relativePath}`,
      relativePath,
      category,
    };
  } catch (e) {
    return {
      success: false,
      entryId: "",
      filePath: "",
      relativePath: "",
      category: "",
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

async function savedMdChangeCategory(
  entryId: string,
  newCategory: string,
): Promise<{ success: boolean; entry?: any; error?: string }> {
  const existing = await idbGet<SavedMdEntry>("savedMd", entryId);
  if (!existing) return { success: false, error: "entry not found" };
  existing.category = newCategory;
  existing.updatedAt = new Date().toISOString();
  await idbPut<SavedMdEntry>("savedMd", existing);
  return { success: true, entry: existing };
}

async function savedMdGetAll(): Promise<any[]> {
  return await idbGetAll<SavedMdEntry>("savedMd");
}

async function savedMdGet(entryId: string): Promise<any | null> {
  const e = await idbGet<SavedMdEntry>("savedMd", entryId);
  return e ?? null;
}

async function savedMdStats(): Promise<{
  total: number;
  byCategory: Record<string, number>;
  lastSaved: string | null;
}> {
  const all = await idbGetAll<SavedMdEntry>("savedMd");
  const byCategory: Record<string, number> = {};
  let lastSaved: string | null = null;
  for (const e of all) {
    byCategory[e.category] = (byCategory[e.category] || 0) + 1;
    if (!lastSaved || e.updatedAt > lastSaved) lastSaved = e.updatedAt;
  }
  return { total: all.length, byCategory, lastSaved };
}

async function savedMdBuildRecommendPrompt(
  markdownContent: string,
): Promise<string> {
  return markdownContent;
}

async function savedMdCategories(): Promise<
  Array<{ id: string; label: string }>
> {
  return DEFAULT_CATEGORIES;
}

// ── Public installer ───────────────────────────────────────────────────────────

/**
 * Installs the web-based archive adapter onto `window.eaArchive`.
 * If `window.eaArchive` already exists (Electron mode), this is a no-op.
 */
export function installWebArchiveAdapter(): void {
  if (window.eaArchive) {
    return;
  }

  window.eaArchive = {
    getProjectFolder,
    openProjectFolder,
    selectProjectFolder,
    scanFolder,
    indexFile,
    indexAllNew,
    onIndexProgress,
    getMaterials,
    searchMaterials,
    deleteMaterial,
    updateMaterialAiMarkdown,
    updateMaterialExtractedText,
    getStats,
    indexPickedFiles: indexPickedFilesViaPicker,
    reindexFile,
    readImageBase64,
    openFile: openFileWeb,

    getApiKey,
    setApiKey,
    getAllApiKeys,

    llmRequest,

    savedMdInitFolders,
    savedMdSave,
    savedMdChangeCategory,
    savedMdGetAll,
    savedMdGet,
    savedMdStats,
    savedMdBuildRecommendPrompt,
    savedMdCategories,
  };
}
