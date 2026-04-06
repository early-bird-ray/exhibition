import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  countNotesByFolder,
  createFolder,
  createNote,
  deleteFolder,
  deleteNote,
  formatNoteDate,
  getFolders,
  getNotes,
  type FolderRecord,
  type NoteRecord,
} from "../../lib/notesStore";
import { extractText } from "../../lib/webTextExtractor";
import { AddMenuModal } from "../../components/AddMenuModal/AddMenuModal";
import { AlertModal } from "../../components/AlertModal/AlertModal";
import { CameraCaptureModal } from "../../components/CameraCaptureModal/CameraCaptureModal";
import { ConfirmModal } from "../../components/ConfirmModal/ConfirmModal";
import { CreateFolderModal } from "../../components/CreateFolderModal/CreateFolderModal";
import { FolderDrawer } from "../../components/FolderDrawer/FolderDrawer";
import { NoteDetailPage } from "../NoteDetailPage/NoteDetailPage";
import { NotesSettingsPage } from "../NotesSettingsPage/NotesSettingsPage";
import styles from "./NotesPage.module.css";

type SortKey = "updated" | "title";
type SortDir = "asc" | "desc";

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

const SUPPORTED_EXTS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".bmp",
  ".tif",
  ".tiff",
  ".webp",
  ".pdf",
]);

function isSupportedFile(name: string): boolean {
  const dot = name.lastIndexOf(".");
  if (dot === -1) return false;
  return SUPPORTED_EXTS.has(name.slice(dot).toLowerCase());
}

export function NotesPage() {
  const [folders, setFolders] = useState<FolderRecord[]>([]);
  const [notes, setNotes] = useState<NoteRecord[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("updated");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [showCreateFolder, setShowCreateFolder] = useState(false);
  const [showCamera, setShowCamera] = useState(false);
  const [showAllFolders, setShowAllFolders] = useState(false);
  const [openedNoteId, setOpenedNoteId] = useState<string | null>(null);
  const [folderToDelete, setFolderToDelete] = useState<FolderRecord | null>(null);
  const [noteToDelete, setNoteToDelete] = useState<NoteRecord | null>(null);
  const [alert, setAlert] = useState<{
    title: string;
    message: string;
    onConfirm?: () => void;
    confirmLabel?: string;
  } | null>(null);

  const [processing, setProcessing] = useState<{
    name: string;
    progress: number;
    index?: number;
    total?: number;
  } | null>(null);
  const cancelRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dirInputRef = useRef<HTMLInputElement>(null);

  const reload = useCallback(() => {
    setFolders(getFolders());
    setNotes(getNotes());
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const visibleNotes = useMemo(() => {
    let list = notes;
    if (selectedFolderId) {
      list = list.filter((n) => n.folderId === selectedFolderId);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter(
        (n) =>
          n.title.toLowerCase().includes(q) ||
          n.markdown.toLowerCase().includes(q) ||
          (n.fileName || "").toLowerCase().includes(q),
      );
    }
    list = [...list].sort((a, b) => {
      let cmp = 0;
      if (sortKey === "updated") {
        cmp = new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime();
      } else {
        cmp = a.title.localeCompare(b.title, "ko");
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [notes, selectedFolderId, searchQuery, sortKey, sortDir]);

  const noteCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    folders.forEach((f) => (counts[f.id] = countNotesByFolder(f.id)));
    return counts;
  }, [folders, notes]);

  const selectedFolder = selectedFolderId
    ? folders.find((f) => f.id === selectedFolderId) || null
    : null;

  // ─── 보관함 생성 ───
  const handleCreateFolder = (name: string, color: string) => {
    createFolder(name, color);
    reload();
    setShowCreateFolder(false);
  };

  // ─── 파일 처리 (선택한 보관함에 OCR 후 노트 생성) ───
  const processFilesIntoFolder = useCallback(
    async (files: File[], folderId: string) => {
      cancelRef.current = false;
      const supported = files.filter((f) => isSupportedFile(f.name));
      const total = supported.length;
      for (let i = 0; i < supported.length; i++) {
        if (cancelRef.current) break;
        const file = supported[i];
        const ext = "." + (file.name.split(".").pop() || "").toLowerCase();
        setProcessing({ name: file.name, progress: 0, index: i + 1, total });

        let dataUrl = "";
        try {
          // 1MB 이하만 원본 저장 (시크릿/모바일에서 localStorage 한도 보호)
          if (file.size <= 1 * 1024 * 1024) {
            dataUrl = await readFileAsDataUrl(file);
          }
        } catch {
          /* noop */
        }

        let extractedText = "";
        let ocrDone = false;
        try {
          const result = await extractText(
            file,
            ext,
            (p) =>
              setProcessing({
                name: file.name,
                progress: Math.round(p * 100),
                index: i + 1,
                total,
              }),
            () => cancelRef.current,
          );
          extractedText = result.text;
          ocrDone = result.ocrDone;
        } catch (err) {
          console.error("[NotesPage] 추출 실패:", err);
        }

        createNote(folderId, file.name, {
          rawText: extractedText,
          markdown: "", // 변환내용은 비워 둠 — 사용자가 AI 정리 또는 직접 입력
          fileName: file.name,
          fileSize: file.size,
          mimeType: file.type,
          ocrDone,
          originalDataUrl: dataUrl || undefined,
        });
      }

      setProcessing(null);
      reload();
    },
    [reload],
  );

  // ─── 파일 업로드 (개별 파일) — 보관함 지정 없이 가능 ───
  const handleUploadFile = () => {
    fileInputRef.current?.click();
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    // 현재 선택된 보관함이 있으면 그쪽으로, 없으면 미지정("")
    void processFilesIntoFolder(files, selectedFolderId || "");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // ─── 폴더 업로드 (OS 폴더 통째로) ───
  const handleUploadDir = () => {
    dirInputRef.current?.click();
  };

  const handleDirSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const allFiles = Array.from(e.target.files || []);
    const files = allFiles.filter((f) => isSupportedFile(f.name));
    if (dirInputRef.current) dirInputRef.current.value = "";
    if (files.length === 0) {
      setAlert({
        title: "처리 가능한 파일이 없어요",
        message: "선택한 폴더에 이미지나 PDF가 없습니다.",
      });
      return;
    }
    // OS 폴더 이름으로 새 보관함 자동 생성 후 그 안에 모두 저장
    // webkitRelativePath: "내폴더이름/file.png" → 첫 세그먼트가 폴더명
    const firstPath = (allFiles[0] as File & { webkitRelativePath?: string }).webkitRelativePath || "";
    const dirName = firstPath.split("/")[0] || "새 보관함";
    const newFolder = createFolder(dirName);
    reload();
    setSelectedFolderId(newFolder.id);
    void processFilesIntoFolder(files, newFolder.id);
  };

  // ─── 카메라 촬영 결과 ───
  const handleCameraCapture = (file: File) => {
    setShowCamera(false);
    // 모달 unmount 직후 처리되도록 다음 tick에 실행
    setTimeout(() => {
      void processFilesIntoFolder([file], selectedFolderId || "");
    }, 0);
  };

  const handleDeleteFolder = () => {
    if (!folderToDelete) return;
    deleteFolder(folderToDelete.id);
    if (selectedFolderId === folderToDelete.id) setSelectedFolderId(null);
    setFolderToDelete(null);
    reload();
  };

  const handleDeleteNote = () => {
    if (!noteToDelete) return;
    deleteNote(noteToDelete.id);
    setNoteToDelete(null);
    reload();
  };

  // ─── 설정 페이지 ───
  if (showSettings) {
    return <NotesSettingsPage onClose={() => setShowSettings(false)} />;
  }

  // ─── 노트 상세 페이지 ───
  if (openedNoteId) {
    return (
      <NoteDetailPage
        noteId={openedNoteId}
        folders={folders}
        onClose={() => {
          setOpenedNoteId(null);
          reload();
        }}
        onDeleted={() => {
          setOpenedNoteId(null);
          reload();
        }}
      />
    );
  }

  return (
    <div className={styles.page}>
      {/* ── 헤더 ── */}
      <header className={styles.header}>
        <button
          type="button"
          className={styles.iconBtn}
          onClick={() => setDrawerOpen(true)}
          aria-label="아카이브 메뉴 열기"
        >
          ☰
        </button>
        <h1 className={styles.headerTitle}>
          {selectedFolder ? selectedFolder.name : "전체 자료"}
        </h1>
        <div className={styles.headerSearch}>
          <input
            type="search"
            className={styles.searchInput}
            placeholder="제목·내용·파일명 검색..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <button type="button" className={styles.iconBtn} aria-label="검색">
            🔍
          </button>
        </div>
        <button
          type="button"
          className={styles.addBtn}
          onClick={() => setShowAddMenu(true)}
          aria-label="추가"
        >
          + 추가
        </button>
      </header>

      {/* 숨겨진 input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,.pdf"
        multiple
        style={{ display: "none" }}
        onChange={handleFileSelected}
      />
      <input
        ref={dirInputRef}
        type="file"
        // @ts-expect-error — non-standard but widely supported
        webkitdirectory=""
        directory=""
        multiple
        style={{ display: "none" }}
        onChange={handleDirSelected}
      />

      {/* ── 보관함 그리드 ── */}
      <section className={styles.foldersSection}>
        {folders.length === 0 ? (
          <div className={styles.emptyFolders}>
            <p className={styles.emptyTitle}>📁 아직 보관함이 없어요</p>
            <p className={styles.emptyText}>
              첫 보관함을 만들어 자료를 정리해 보세요
            </p>
            <button
              type="button"
              className={styles.emptyCreateBtn}
              onClick={() => setShowCreateFolder(true)}
            >
              + 첫 보관함 만들기
            </button>
          </div>
        ) : (
          <div className={styles.folderGrid}>
            {(showAllFolders ? folders : folders.slice(0, 6)).map((f) => {
              const selected = f.id === selectedFolderId;
              return (
                <div
                  key={f.id}
                  className={[styles.folderCard, selected && styles.folderCardSelected]
                    .filter(Boolean)
                    .join(" ")}
                  onClick={() => setSelectedFolderId(selected ? null : f.id)}
                >
                  <div
                    className={styles.folderTab}
                    style={{ background: f.color }}
                  />
                  <div className={styles.folderCount}>{noteCounts[f.id] ?? 0}</div>
                  <div className={styles.folderName}>{f.name}</div>
                  <button
                    type="button"
                    className={styles.folderDeleteBtn}
                    onClick={(e) => {
                      e.stopPropagation();
                      setFolderToDelete(f);
                    }}
                    aria-label="보관함 삭제"
                  >
                    ✕
                  </button>
                </div>
              );
            })}
            <div
              className={styles.folderAddCard}
              onClick={() => setShowCreateFolder(true)}
            >
              <div className={styles.folderAddIcon}>+</div>
              <div className={styles.folderAddText}>보관함 추가</div>
            </div>
          </div>
        )}
        {folders.length > 6 && (
          <div className={styles.folderMoreWrap}>
            <button
              type="button"
              className={styles.folderMoreBtn}
              onClick={() => setShowAllFolders((v) => !v)}
            >
              {showAllFolders
                ? "접기 ▲"
                : `더보기 (${folders.length - 6}개) ▼`}
            </button>
          </div>
        )}
      </section>

      {folders.length > 0 && (
        <div className={styles.sortBar}>
          <button
            type="button"
            className={styles.sortKeyBtn}
            onClick={() =>
              setSortKey(sortKey === "updated" ? "title" : "updated")
            }
          >
            {sortKey === "updated" ? "📅 수정 날짜순" : "🔤 제목순"}
          </button>
          <button
            type="button"
            className={styles.sortDirBtn}
            onClick={() => setSortDir(sortDir === "desc" ? "asc" : "desc")}
            aria-label={sortDir === "desc" ? "내림차순" : "오름차순"}
          >
            {sortDir === "desc" ? "↓" : "↑"}
          </button>
        </div>
      )}

      {processing && (
        <div className={styles.processingBar}>
          <div className={styles.processingHeader}>
            <span>
              {processing.total && processing.total > 1 && (
                <strong>[{processing.index}/{processing.total}] </strong>
              )}
              📄 {processing.name} 처리 중...
            </span>
            <button
              type="button"
              className={styles.cancelBtn}
              onClick={() => {
                cancelRef.current = true;
              }}
            >
              ⏹ 중지
            </button>
          </div>
          <div className={styles.progressBar}>
            <div
              className={styles.progressFill}
              style={{ width: `${processing.progress}%` }}
            />
          </div>
        </div>
      )}

      {/* ── 자료 카드 리스트 ── */}
      <section className={styles.notesSection}>
        {folders.length === 0 ? null : visibleNotes.length === 0 ? (
          <div className={styles.emptyNotes}>
            <p className={styles.emptyTitle}>
              {searchQuery ? "🔍 검색 결과가 없어요" : "📄 자료가 없어요"}
            </p>
            <p className={styles.emptyText}>
              {searchQuery
                ? `"${searchQuery}"에 일치하는 자료를 찾을 수 없습니다`
                : "오른쪽 위 + 추가 버튼으로 파일을 가져와 보세요"}
            </p>
          </div>
        ) : (
          <div className={styles.fileList}>
            {visibleNotes.map((n) => {
              const folder = folders.find((f) => f.id === n.folderId);
              return (
                <div
                  key={n.id}
                  className={styles.fileCard}
                  onClick={() => setOpenedNoteId(n.id)}
                >
                  <div className={styles.fileMain}>
                    <div className={styles.fileName}>{n.title}</div>
                    <div className={styles.fileMeta}>
                      <span>{folder?.name || "보관함 미지정"}</span>
                      {n.fileSize !== undefined && (
                        <>
                          <span>·</span>
                          <span>{(n.fileSize / 1024).toFixed(1)} KB</span>
                        </>
                      )}
                      <span>·</span>
                      <span>{formatNoteDate(n.updatedAt)}</span>
                    </div>
                  </div>
                  <div className={styles.fileBadges}>
                    {n.fileName && (n.ocrDone ? (
                      <span className={[styles.badge, styles.badgeOk].join(" ")}>
                        ● OCR 완료
                      </span>
                    ) : (
                      <span className={[styles.badge, styles.badgeFail].join(" ")}>
                        ● OCR 실패
                      </span>
                    ))}
                  </div>
                  <button
                    type="button"
                    className={styles.fileDeleteBtn}
                    onClick={(e) => {
                      e.stopPropagation();
                      setNoteToDelete(n);
                    }}
                    aria-label="삭제"
                  >
                    ✕
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ── 우하단 카메라 버튼 ── */}
      <div className={styles.fabGroup}>
        <button
          type="button"
          className={styles.fab}
          onClick={() => setShowCamera(true)}
          aria-label="카메라"
          title="카메라"
        >
          📷
        </button>
      </div>

      {/* ── 햄버거 드로어 ── */}
      <FolderDrawer
        open={drawerOpen}
        folders={folders}
        selectedFolderId={selectedFolderId}
        noteCounts={noteCounts}
        onSelectFolder={setSelectedFolderId}
        onClose={() => setDrawerOpen(false)}
        onCreateFolder={() => {
          setDrawerOpen(false);
          setShowCreateFolder(true);
        }}
        onOpenSettings={() => setShowSettings(true)}
      />

      {/* ── 모달들 ── */}
      {showAddMenu && (
        <AddMenuModal
          onUploadFolder={() => {
            setShowAddMenu(false);
            handleUploadDir();
          }}
          onUploadFile={() => {
            setShowAddMenu(false);
            handleUploadFile();
          }}
          onClose={() => setShowAddMenu(false)}
        />
      )}

      {showCamera && (
        <CameraCaptureModal
          onCapture={handleCameraCapture}
          onClose={() => setShowCamera(false)}
        />
      )}

      {showCreateFolder && (
        <CreateFolderModal
          onCreate={handleCreateFolder}
          onClose={() => setShowCreateFolder(false)}
        />
      )}

      {folderToDelete && (
        <ConfirmModal
          variant="danger"
          title="보관함을 삭제할까요?"
          message={`"${folderToDelete.name}" 보관함과 그 안의 모든 자료가 함께 삭제됩니다. 이 작업은 되돌릴 수 없습니다.`}
          confirmLabel="삭제"
          onConfirm={handleDeleteFolder}
          onCancel={() => setFolderToDelete(null)}
        />
      )}

      {noteToDelete && (
        <ConfirmModal
          variant="danger"
          title="자료를 삭제할까요?"
          message={`"${noteToDelete.title}"을(를) 삭제합니다. 이 작업은 되돌릴 수 없습니다.`}
          confirmLabel="삭제"
          onConfirm={handleDeleteNote}
          onCancel={() => setNoteToDelete(null)}
        />
      )}

      {alert && (
        <AlertModal
          variant="warning"
          title={alert.title}
          message={alert.message}
          onClose={() => setAlert(null)}
          onConfirm={alert.onConfirm}
          confirmLabel={alert.confirmLabel}
        />
      )}
    </div>
  );
}
