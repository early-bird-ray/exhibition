/**
 * Notes Store — 폴더(행사) + 노트(부스/항목) CRUD
 *
 * 저장소: localStorage
 * - 폴더와 노트 메타데이터만 저장 (첨부 파일은 노트 본문/마크다운에 OCR 결과로 합쳐짐)
 *
 * 데이터 모델:
 *   FolderRecord  : 행사
 *   NoteRecord    : 부스/항목 (마크다운 본문 포함)
 */

const FOLDERS_KEY = "ea-archive:folders";
const NOTES_KEY = "ea-archive:notes";

export interface FolderRecord {
  id: string;
  name: string;
  color: string; // 카드 상단 색 탭
  createdAt: string;
  updatedAt: string;
}

export interface NoteAttachmentMeta {
  id: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  addedAt: string;
}

export interface NoteRecord {
  id: string;
  folderId: string;
  title: string;
  markdown: string;            // AI 마크다운 (변환 내용) — 사용자 편집 가능
  rawText: string;             // OCR/PDF 추출 원본 텍스트
  summary: string;             // AI 요약
  attachments: NoteAttachmentMeta[];
  // ─── 파일 메타 (파일에서 만든 노트일 때) ───
  fileName?: string;
  fileSize?: number;
  mimeType?: string;
  ocrDone?: boolean;
  originalDataUrl?: string;    // base64 data URL — 원본 미리보기용
  createdAt: string;
  updatedAt: string;
}

export const FOLDER_COLORS = [
  "#10b981", // emerald
  "#3b82f6", // blue
  "#ef4444", // red
  "#78716c", // stone
  "#06b6d4", // cyan
  "#f59e0b", // amber
  "#a855f7", // purple
  "#f472b6", // pink
  "#8b5cf6", // violet
  "#84cc16", // lime
];

function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
}

function nowIso(): string {
  return new Date().toISOString();
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    // QuotaExceededError 등 — 이미지 dataUrl 같은 큰 필드를 떨궈내고 재시도
    if (key === NOTES_KEY && Array.isArray(value)) {
      const trimmed = (value as unknown as NoteRecord[]).map((n) => ({
        ...n,
        originalDataUrl: undefined,
      }));
      try {
        localStorage.setItem(key, JSON.stringify(trimmed));
        console.warn("[notesStore] 저장 공간 부족으로 원본 이미지 데이터를 떨궈냈습니다.");
        return;
      } catch (err2) {
        console.error("[notesStore] 저장 실패:", err2);
        throw err2;
      }
    }
    throw err;
  }
}

// ─── Folders ───────────────────────────────────────────────

export function getFolders(): FolderRecord[] {
  return readJson<FolderRecord[]>(FOLDERS_KEY, []);
}

export function getFolder(id: string): FolderRecord | undefined {
  return getFolders().find((f) => f.id === id);
}

export function createFolder(name: string, color?: string): FolderRecord {
  const folders = getFolders();
  const folder: FolderRecord = {
    id: uid(),
    name: name.trim(),
    color: color || FOLDER_COLORS[folders.length % FOLDER_COLORS.length],
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  folders.push(folder);
  writeJson(FOLDERS_KEY, folders);
  return folder;
}

export function updateFolder(
  id: string,
  patch: Partial<Pick<FolderRecord, "name" | "color">>,
): FolderRecord | null {
  const folders = getFolders();
  const idx = folders.findIndex((f) => f.id === id);
  if (idx === -1) return null;
  folders[idx] = { ...folders[idx], ...patch, updatedAt: nowIso() };
  writeJson(FOLDERS_KEY, folders);
  return folders[idx];
}

export function deleteFolder(id: string): boolean {
  const folders = getFolders().filter((f) => f.id !== id);
  writeJson(FOLDERS_KEY, folders);
  // 해당 폴더의 노트도 함께 삭제
  const notes = getNotes().filter((n) => n.folderId !== id);
  writeJson(NOTES_KEY, notes);
  return true;
}

// ─── Notes ─────────────────────────────────────────────────

export function getNotes(): NoteRecord[] {
  return readJson<NoteRecord[]>(NOTES_KEY, []);
}

export function getNote(id: string): NoteRecord | undefined {
  return getNotes().find((n) => n.id === id);
}

export function getNotesByFolder(folderId: string): NoteRecord[] {
  return getNotes().filter((n) => n.folderId === folderId);
}

export function countNotesByFolder(folderId: string): number {
  return getNotesByFolder(folderId).length;
}

export function createNote(
  folderId: string,
  title: string,
  extra: Partial<NoteRecord> = {},
): NoteRecord {
  const notes = getNotes();
  const note: NoteRecord = {
    id: uid(),
    folderId,
    title: title.trim() || "제목 없음",
    markdown: "",
    rawText: "",
    summary: "",
    attachments: [],
    createdAt: nowIso(),
    updatedAt: nowIso(),
    ...extra,
  };
  notes.push(note);
  writeJson(NOTES_KEY, notes);
  return note;
}

export function updateNote(
  id: string,
  patch: Partial<NoteRecord>,
): NoteRecord | null {
  const notes = getNotes();
  const idx = notes.findIndex((n) => n.id === id);
  if (idx === -1) return null;
  notes[idx] = { ...notes[idx], ...patch, updatedAt: nowIso() };
  writeJson(NOTES_KEY, notes);
  return notes[idx];
}

export function deleteNote(id: string): boolean {
  const notes = getNotes().filter((n) => n.id !== id);
  writeJson(NOTES_KEY, notes);
  return true;
}

// ─── Helpers ───────────────────────────────────────────────

export function formatNoteDate(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const sameYear = d.getFullYear() === now.getFullYear();
  if (sameYear) return `${d.getMonth() + 1}월 ${d.getDate()}일`;
  return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`;
}

export function markdownPreview(md: string, maxLen = 220): string {
  // 마크다운 기호 일부 제거하여 본문만 미리보기
  return md
    .replace(/^#+\s*/gm, "")
    .replace(/[*_`>~]/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .trim()
    .slice(0, maxLen);
}
