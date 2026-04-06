/**
 * webArchiveAdapter.ts
 *
 * Browser-compatible adapter for window.eaArchive.
 * Replaces Electron IPC calls with Web APIs + localStorage
 * when running outside Electron (i.e., in a regular browser).
 */

// ── Type aliases derived from the global Window["eaArchive"] interface ─────────

type EaArchive = NonNullable<Window["eaArchive"]>;
type MaterialRecord = Awaited<ReturnType<EaArchive["getMaterials"]>>[number];
type ScanResult = Awaited<ReturnType<EaArchive["scanFolder"]>>;
type IndexProgress = Parameters<Parameters<EaArchive["onIndexProgress"]>[0]>[0];
type KmsStats = Awaited<ReturnType<EaArchive["getStats"]>>;

// ── File System Access API type augmentations (Chromium-based browsers) ────────

declare global {
  interface Window {
    showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle>;
    showOpenFilePicker?: (options?: {
      multiple?: boolean;
      types?: Array<{ description: string; accept: Record<string, string[]> }>;
    }) => Promise<FileSystemFileHandle[]>;
  }
  interface FileSystemDirectoryHandle {
    values(): AsyncIterableIterator<FileSystemFileHandle | FileSystemDirectoryHandle>;
  }
}

import { extractText } from "./webTextExtractor";

// ── Constants ──────────────────────────────────────────────────────────────────

const STORAGE_KEY_MATERIALS = "ea_materials";
const STORAGE_KEY_PROJECT_FOLDER = "ea_project_folder";
const DEFAULT_PROJECT_FOLDER = "Desktop/전시자료";

const SUPPORTED_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".bmp",
  ".tiff",
  ".tif",
  ".webp",
  ".pdf",
]);

// ── Module-level state ─────────────────────────────────────────────────────────

let directoryHandle: FileSystemDirectoryHandle | null = null;
const progressCallbacks = new Set<(data: IndexProgress) => void>();

/** 파일 추가(피커)로만 인덱싱된 항목 — 브라우저 세션 동안 원본 File 보관 (경로 없음 대비) */
const pickedFileCache = new Map<string, File>();

// ── localStorage helpers ───────────────────────────────────────────────────────

function loadMaterials(): MaterialRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_MATERIALS);
    return raw ? (JSON.parse(raw) as MaterialRecord[]) : [];
  } catch {
    return [];
  }
}

function saveMaterials(materials: MaterialRecord[]): void {
  localStorage.setItem(STORAGE_KEY_MATERIALS, JSON.stringify(materials));
}

function loadProjectFolder(): string {
  return localStorage.getItem(STORAGE_KEY_PROJECT_FOLDER) || DEFAULT_PROJECT_FOLDER;
}

function saveProjectFolder(folder: string): void {
  localStorage.setItem(STORAGE_KEY_PROJECT_FOLDER, folder);
}

// ── Utility helpers ────────────────────────────────────────────────────────────

function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

function getExtension(name: string): string {
  const dotIdx = name.lastIndexOf(".");
  return dotIdx === -1 ? "" : name.slice(dotIdx).toLowerCase();
}

function classifyMaterialType(ext: string): string {
  if ([".jpg", ".jpeg", ".png", ".bmp", ".webp"].includes(ext)) return "image";
  if ([".tiff", ".tif"].includes(ext)) return "image";
  if (ext === ".pdf") return "pdf";
  return "unknown";
}

function isFileSystemAccessSupported(): boolean {
  return typeof window.showDirectoryPicker === "function";
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
}

// ── Recursive directory scanning ───────────────────────────────────────────────

interface ScannedFile {
  path: string;
  name: string;
  ext: string;
  handle: FileSystemFileHandle;
}

async function scanDirectoryRecursive(
  dirHandle: FileSystemDirectoryHandle,
  pathPrefix: string = "",
): Promise<ScannedFile[]> {
  const results: ScannedFile[] = [];

  for await (const entry of dirHandle.values()) {
    const entryPath = pathPrefix ? `${pathPrefix}/${entry.name}` : entry.name;

    if (entry.kind === "directory") {
      const subResults = await scanDirectoryRecursive(
        entry as FileSystemDirectoryHandle,
        entryPath,
      );
      results.push(...subResults);
    } else if (entry.kind === "file") {
      const ext = getExtension(entry.name);
      if (SUPPORTED_EXTENSIONS.has(ext)) {
        results.push({
          path: entryPath,
          name: entry.name,
          ext,
          handle: entry as FileSystemFileHandle,
        });
      }
    }
  }

  return results;
}

// ── Emit progress to all registered callbacks ──────────────────────────────────

function emitProgress(data: IndexProgress): void {
  for (const cb of progressCallbacks) {
    try {
      cb(data);
    } catch {
      // ignore callback errors
    }
  }
}

// ── Core adapter implementations ───────────────────────────────────────────────

async function getProjectFolder(): Promise<string> {
  return loadProjectFolder();
}

async function openProjectFolder(): Promise<boolean> {
  if (!isFileSystemAccessSupported()) {
    alert("이 브라우저에서는 폴더 열기를 지원하지 않습니다.\nChrome, Edge 등 Chromium 기반 브라우저를 사용해 주세요.");
    return false;
  }

  try {
    directoryHandle = await window.showDirectoryPicker!();
    saveProjectFolder(directoryHandle.name);
    return true;
  } catch {
    return false;
  }
}

async function selectProjectFolder(): Promise<string | null> {
  if (!isFileSystemAccessSupported()) {
    alert("이 브라우저에서는 폴더 열기를 지원하지 않습니다. Electron 모드로 실행해 주세요.");
    return null;
  }

  try {
    directoryHandle = await window.showDirectoryPicker!();
    const folderName = directoryHandle.name;
    saveProjectFolder(folderName);
    return folderName;
  } catch {
    // User cancelled the picker
    return null;
  }
}

async function scanFolder(_folderPath?: string): Promise<ScanResult> {
  if (!directoryHandle) {
    if (!isFileSystemAccessSupported()) {
      alert("이 브라우저에서는 폴더 스캔을 지원하지 않습니다.\nChrome, Edge 등 Chromium 기반 브라우저를 사용해 주세요.");
      return { files: [], totalCount: 0, newCount: 0, existingCount: 0 };
    }
    try {
      directoryHandle = await window.showDirectoryPicker!();
      saveProjectFolder(directoryHandle.name);
    } catch {
      return { files: [], totalCount: 0, newCount: 0, existingCount: 0 };
    }
  }

  const scannedFiles = await scanDirectoryRecursive(directoryHandle);
  const existingMaterials = loadMaterials();
  const existingPaths = new Set(existingMaterials.map((m) => m.relativePath));

  const files = scannedFiles.map((f) => ({
    path: f.path,
    name: f.name,
    isNew: !existingPaths.has(f.path),
    ext: f.ext,
  }));

  const newCount = files.filter((f) => f.isNew).length;

  return {
    files,
    totalCount: files.length,
    newCount,
    existingCount: files.length - newCount,
  };
}

async function indexFile(filePath: string, _projectFolder?: string): Promise<MaterialRecord> {
  let fileSize = 0;
  let fileModified = new Date().toISOString();
  let extractedText = "";
  let ocrDone = false;

  const fileName = filePath.split("/").pop() || filePath;
  const ext = getExtension(fileName);

  if (directoryHandle) {
    try {
      const pathParts = filePath.split("/");
      let currentDir = directoryHandle;

      for (let i = 0; i < pathParts.length - 1; i++) {
        currentDir = await currentDir.getDirectoryHandle(pathParts[i]);
      }

      const fileHandle = await currentDir.getFileHandle(pathParts[pathParts.length - 1]);
      const file = await fileHandle.getFile();
      fileSize = file.size;
      fileModified = new Date(file.lastModified).toISOString();

      // Perform actual text extraction (OCR for images, text extraction for PDFs)
      const result = await extractText(file, ext);
      extractedText = result.text;
      ocrDone = result.ocrDone;

      // Fallback if extraction returned empty
      if (!extractedText) {
        extractedText = `[${ext.replace(".", "").toUpperCase()}] ${fileName} (${formatBytes(file.size)})`;
      }
    } catch (err) {
      console.error("[webArchiveAdapter] indexFile error:", err);
      extractedText = fileName;
    }
  } else {
    extractedText = fileName;
  }

  const now = new Date().toISOString();

  const record: MaterialRecord = {
    id: generateId(),
    filePath,
    relativePath: filePath,
    fileName,
    category: filePath.split("/").length > 1 ? filePath.split("/")[0] : "기타",
    materialType: classifyMaterialType(ext),
    extractedText,
    fileSize,
    fileModified,
    ocrDone,
    tags: [],
    createdAt: now,
    updatedAt: now,
  };

  const materials = loadMaterials();
  const dupIdx = materials.findIndex((m) => m.relativePath === filePath || m.filePath === filePath);
  if (dupIdx >= 0) {
    const prev = materials[dupIdx];
    materials[dupIdx] = {
      ...prev,
      ...record,
      id: prev.id,
      createdAt: prev.createdAt,
      aiMarkdown: prev.aiMarkdown,
    };
    saveMaterials(materials);
    return materials[dupIdx];
  }

  materials.push(record);
  saveMaterials(materials);

  return record;
}

async function indexAllNew(_folderPath?: string): Promise<{ indexed: number; total: number }> {
  const scanResult = await scanFolder(_folderPath);
  const newFiles = scanResult.files.filter((f) => f.isNew);
  const total = newFiles.length;
  let indexed = 0;

  for (const file of newFiles) {
    emitProgress({
      current: indexed + 1,
      total,
      fileName: file.name,
      done: false,
    });

    try {
      await indexFile(file.path);
      indexed++;
    } catch (err) {
      emitProgress({
        current: indexed + 1,
        total,
        fileName: file.name,
        done: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  emitProgress({
    current: total,
    total,
    fileName: "",
    done: true,
  });

  return { indexed, total };
}

async function reindexFile(id: string): Promise<MaterialRecord | null> {
  const materials = loadMaterials();
  const idx = materials.findIndex((m) => m.id === id);
  if (idx === -1) return null;

  const existing = materials[idx];

  // Try to get the file from directoryHandle
  if (!directoryHandle) {
    // No directory handle - try file picker for single file
    let file: File | null = null;
    try {
      if (typeof window.showOpenFilePicker === "function") {
        const [handle] = await window.showOpenFilePicker({
          multiple: false,
          types: [
            {
              description: "Images & PDFs",
              accept: {
                "image/*": [".jpg", ".jpeg", ".png", ".bmp", ".tiff", ".tif", ".webp"],
                "application/pdf": [".pdf"],
              },
            },
          ],
        });
        file = await handle.getFile();
      } else {
        const files = await pickFilesViaInput();
        file = files[0] || null;
      }
    } catch {
      return null;
    }
    if (!file) return null;

    const ext = getExtension(file.name);
    const result = await extractText(file, ext);

    existing.extractedText = result.text || existing.fileName;
    existing.ocrDone = result.ocrDone;
    existing.fileSize = file.size;
    existing.updatedAt = new Date().toISOString();
    materials[idx] = existing;
    saveMaterials(materials);
    return existing;
  }

  // Try to navigate directory handle to find the file
  try {
    const pathParts = existing.relativePath.split("/");
    let currentDir = directoryHandle;
    for (let i = 0; i < pathParts.length - 1; i++) {
      currentDir = await currentDir.getDirectoryHandle(pathParts[i]);
    }
    const fileHandle = await currentDir.getFileHandle(pathParts[pathParts.length - 1]);
    const file = await fileHandle.getFile();
    const ext = getExtension(file.name);

    const result = await extractText(file, ext);
    existing.extractedText = result.text || existing.fileName;
    existing.ocrDone = result.ocrDone;
    existing.fileSize = file.size;
    existing.fileModified = new Date(file.lastModified).toISOString();
    existing.updatedAt = new Date().toISOString();
    materials[idx] = existing;
    saveMaterials(materials);
    return existing;
  } catch {
    // If directory navigation fails, fall back to file picker
    let file: File | null = null;
    try {
      if (typeof window.showOpenFilePicker === "function") {
        const [handle] = await window.showOpenFilePicker({ multiple: false });
        file = await handle.getFile();
      } else {
        const files = await pickFilesViaInput();
        file = files[0] || null;
      }
    } catch {
      return null;
    }
    if (!file) return null;

    const ext = getExtension(file.name);
    const result = await extractText(file, ext);
    existing.extractedText = result.text || existing.fileName;
    existing.ocrDone = result.ocrDone;
    existing.fileSize = file.size;
    existing.updatedAt = new Date().toISOString();
    materials[idx] = existing;
    saveMaterials(materials);
    return existing;
  }
}

async function indexPickedFiles(): Promise<{ indexed: number; total: number }> {
  // Use the native file picker to let users select individual files
  let files: File[];
  try {
    if (typeof window.showOpenFilePicker === "function") {
      const handles = await window.showOpenFilePicker({
        multiple: true,
        types: [
          {
            description: "Images & PDFs",
            accept: {
              "image/*": [".jpg", ".jpeg", ".png", ".bmp", ".tiff", ".tif", ".webp"],
              "application/pdf": [".pdf"],
            },
          },
        ],
      });
      files = await Promise.all(handles.map((h: FileSystemFileHandle) => h.getFile()));
    } else {
      // Fallback: use input[type=file]
      files = await pickFilesViaInput();
    }
  } catch {
    // User cancelled
    return { indexed: 0, total: 0 };
  }

  if (files.length === 0) return { indexed: 0, total: 0 };

  const existingMaterials = loadMaterials();
  const existingNames = new Set(existingMaterials.map((m) => m.fileName));
  const newFiles = files.filter((f) => !existingNames.has(f.name));
  const total = newFiles.length;
  let indexed = 0;

  for (const file of newFiles) {
    emitProgress({
      current: indexed + 1,
      total,
      fileName: file.name,
      done: false,
    });

    try {
      const ext = getExtension(file.name);
      const result = await extractText(file, ext);
      let extractedText = result.text;
      if (!extractedText) {
        extractedText = `[${ext.replace(".", "").toUpperCase()}] ${file.name} (${formatBytes(file.size)})`;
      }

      const now = new Date().toISOString();
      pickedFileCache.set(file.name, file);

      const record: MaterialRecord = {
        id: generateId(),
        filePath: file.name,
        relativePath: file.name,
        fileName: file.name,
        category: "기타",
        materialType: classifyMaterialType(ext),
        extractedText,
        fileSize: file.size,
        fileModified: new Date(file.lastModified).toISOString(),
        ocrDone: result.ocrDone,
        tags: [],
        createdAt: now,
        updatedAt: now,
      };

      const materials = loadMaterials();
      const dupIdx = materials.findIndex((m) => m.fileName === file.name);
      if (dupIdx >= 0) {
        const prev = materials[dupIdx];
        materials[dupIdx] = {
          ...prev,
          ...record,
          id: prev.id,
          createdAt: prev.createdAt,
          aiMarkdown: prev.aiMarkdown,
        };
      } else {
        materials.push(record);
      }
      saveMaterials(materials);
      indexed++;
    } catch (err) {
      emitProgress({
        current: indexed + 1,
        total,
        fileName: file.name,
        done: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  emitProgress({ current: total, total, fileName: "", done: true });
  return { indexed, total };
}

/** Fallback file picker using hidden input element */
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
    input.oncancel = () => resolve([]);
    input.click();
  });
}

function onIndexProgress(callback: (data: IndexProgress) => void): () => void {
  progressCallbacks.add(callback);
  return () => {
    progressCallbacks.delete(callback);
  };
}

async function getMaterials(): Promise<MaterialRecord[]> {
  return loadMaterials();
}

async function searchMaterials(query?: string, _filters?: Record<string, string>): Promise<MaterialRecord[]> {
  const materials = loadMaterials();
  if (!query || !query.trim()) return materials;

  const lowerQuery = query.toLowerCase();
  return materials.filter((m) => {
    const haystack = `${m.fileName} ${m.extractedText} ${m.category}`.toLowerCase();
    return haystack.includes(lowerQuery);
  });
}

async function deleteMaterial(id: string): Promise<boolean> {
  const materials = loadMaterials();
  const idx = materials.findIndex((m) => m.id === id);
  if (idx === -1) return false;

  const name = materials[idx].fileName;
  materials.splice(idx, 1);
  pickedFileCache.delete(name);
  saveMaterials(materials);
  return true;
}

async function updateMaterialAiMarkdown(id: string, aiMarkdown: string): Promise<MaterialRecord | null> {
  const materials = loadMaterials();
  const idx = materials.findIndex((m) => m.id === id);
  if (idx === -1) return null;
  const now = new Date().toISOString();
  const updated: MaterialRecord = { ...materials[idx], aiMarkdown, updatedAt: now };
  materials[idx] = updated;
  saveMaterials(materials);
  return updated;
}

async function getStats(): Promise<KmsStats> {
  const materials = loadMaterials();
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

// ── Image base64 reader (browser) ─────────────────────────────────────────

const MIME_MAP: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".bmp": "image/bmp",
  ".tiff": "image/tiff",
  ".tif": "image/tiff",
};

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function readImageBase64(
  filePath: string,
): Promise<{ base64: string; mimeType: string; error: string | null }> {
  const fileName = filePath.split("/").pop() || filePath;
  const ext = getExtension(fileName);
  const mimeType = MIME_MAP[ext] || "image/png";

  // 방법 1: directoryHandle에서 파일 탐색
  if (directoryHandle) {
    try {
      const pathParts = filePath.split("/");
      let currentDir = directoryHandle;
      for (let i = 0; i < pathParts.length - 1; i++) {
        currentDir = await currentDir.getDirectoryHandle(pathParts[i]);
      }
      const fileHandle = await currentDir.getFileHandle(pathParts[pathParts.length - 1]);
      const file = await fileHandle.getFile();
      const buffer = await file.arrayBuffer();
      return { base64: arrayBufferToBase64(buffer), mimeType, error: null };
    } catch {
      // 폴더 탐색 실패 시 파일 선택 폴백
    }
  }

  // 방법 2: 파일 선택 다이얼로그
  try {
    let file: File | null = null;
    if (typeof window.showOpenFilePicker === "function") {
      const [handle] = await window.showOpenFilePicker({
        multiple: false,
        types: [
          {
            description: "이미지 파일",
            accept: { "image/*": [".jpg", ".jpeg", ".png", ".bmp", ".tiff", ".tif", ".webp"] },
          },
        ],
      });
      file = await handle.getFile();
    } else {
      const files = await pickFilesViaInput();
      file = files[0] || null;
    }

    if (!file) {
      return { base64: "", mimeType: "", error: "파일을 선택하지 않았습니다." };
    }

    const buffer = await file.arrayBuffer();
    const fileMime = MIME_MAP[getExtension(file.name)] || file.type || "image/png";
    return { base64: arrayBufferToBase64(buffer), mimeType: fileMime, error: null };
  } catch {
    return { base64: "", mimeType: "", error: "이미지 파일을 읽을 수 없습니다." };
  }
}

type OpenFileResult = { ok: boolean; error?: string };

/** 브라우저: 프로젝트 폴더(File System Access) 또는 같은 세션의 파일 추가 캐시로 원본 미리보기 */
async function openFileWeb(filePath: string): Promise<OpenFileResult> {
  const rel = (filePath || "").trim();
  if (!rel) return { ok: false, error: "파일 경로가 없습니다." };

  const fileName = rel.split("/").pop() || rel;

  const openBlob = (file: File): OpenFileResult => {
    try {
      const url = URL.createObjectURL(file);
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
      return { ok: false, error: e instanceof Error ? e.message : "미리보기 URL을 만들 수 없습니다." };
    }
  };

  const cached = pickedFileCache.get(fileName);
  if (cached) return openBlob(cached);

  if (!directoryHandle) {
    return {
      ok: false,
      error:
        "프로젝트 폴더를 먼저 선택한 뒤 스캔·인덱싱해 주세요. 또는 「파일 추가」로 넣은 직후 같은 브라우저 탭에서만 원본 보기가 됩니다.",
    };
  }

  try {
    const pathParts = rel.split("/").filter(Boolean);
    if (pathParts.length === 0) return { ok: false, error: "유효하지 않은 경로입니다." };
    let currentDir = directoryHandle;
    for (let i = 0; i < pathParts.length - 1; i++) {
      currentDir = await currentDir.getDirectoryHandle(pathParts[i]);
    }
    const fh = await currentDir.getFileHandle(pathParts[pathParts.length - 1]);
    const file = await fh.getFile();
    return openBlob(file);
  } catch {
    return {
      ok: false,
      error:
        "원본을 찾을 수 없습니다. 인덱싱할 때 선택한 폴더와 동일한 권한이 있는지, 파일 이름이 바뀌지 않았는지 확인해 주세요.",
    };
  }
}

// ── Public installer ───────────────────────────────────────────────────────────

/**
 * Installs the web-based archive adapter onto `window.eaArchive`.
 * If `window.eaArchive` already exists (Electron mode), this is a no-op.
 */
export function installWebArchiveAdapter(): void {
  if (window.eaArchive) {
    // Electron preload bridge already present — do nothing.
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
    getStats,
    indexPickedFiles,
    reindexFile,
    readImageBase64: readImageBase64,
    openFile: openFileWeb,
    // ── API 키: 공급자별 localStorage (연결 테스트 성공 시에만 App에서 저장 호출)
    getApiKey: (provider: string) => {
      const p = (provider || "gemini").toLowerCase();
      const per = localStorage.getItem(`ea_api_key_${p}`) || "";
      if (per) return Promise.resolve(per);
      const legacy = localStorage.getItem("ea_api_key");
      if (!legacy) return Promise.resolve("");
      if (p === "gemini" && legacy.startsWith("AIza")) {
        localStorage.setItem("ea_api_key_gemini", legacy);
        localStorage.removeItem("ea_api_key");
        return Promise.resolve(legacy);
      }
      if (p === "gpt" && legacy.startsWith("sk-") && !legacy.startsWith("sk-ant")) {
        localStorage.setItem("ea_api_key_gpt", legacy);
        localStorage.removeItem("ea_api_key");
        return Promise.resolve(legacy);
      }
      if (p === "claude" && legacy.startsWith("sk-ant")) {
        localStorage.setItem("ea_api_key_claude", legacy);
        localStorage.removeItem("ea_api_key");
        return Promise.resolve(legacy);
      }
      return Promise.resolve("");
    },
    setApiKey: (provider: string, apiKey: string) => {
      const p = (provider || "").toLowerCase();
      if (!p) return Promise.resolve(false);
      const k = `ea_api_key_${p}`;
      if (apiKey && apiKey.trim()) localStorage.setItem(k, apiKey.trim());
      else localStorage.removeItem(k);
      return Promise.resolve(true);
    },
    getAllApiKeys: () => {
      const out: Record<string, string> = {};
      for (const id of ["gemini", "gpt", "claude"] as const) {
        const v = localStorage.getItem(`ea_api_key_${id}`);
        if (v) out[id.toUpperCase() + "_API_KEY"] = v;
      }
      return Promise.resolve(out);
    },

    // ── Saved Markdown DB (2026-04-05) — 브라우저 모드에서는 no-op
    savedMdInitFolders: () => Promise.resolve({ success: true, baseFolder: "" }),
    savedMdSave: () =>
      Promise.resolve({
        success: false,
        entryId: "",
        filePath: "",
        relativePath: "",
        category: "",
      }),
    savedMdChangeCategory: () => Promise.resolve({ success: false }),
    savedMdGetAll: () => Promise.resolve([]),
    savedMdGet: () => Promise.resolve(null),
    savedMdStats: () => Promise.resolve({ total: 0, byCategory: {}, lastSaved: null }),
    savedMdBuildRecommendPrompt: (content: string) => Promise.resolve(content),
    savedMdCategories: () =>
      Promise.resolve([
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
      ]),
  };
}
