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
import { ConfirmModal } from "../../components/ConfirmModal/ConfirmModal";
import { CreateFolderModal } from "../../components/CreateFolderModal/CreateFolderModal";
import { FolderDrawer } from "../../components/FolderDrawer/FolderDrawer";
import { NoteDetailPage } from "../NoteDetailPage/NoteDetailPage";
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

export function NotesPage() {
  const [folders, setFolders] = useState<FolderRecord[]>([]);
  const [notes, setNotes] = useState<NoteRecord[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("updated");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [showCreateFolder, setShowCreateFolder] = useState(false);
  const [openedNoteId, setOpenedNoteId] = useState<string | null>(null);
  const [folderToDelete, setFolderToDelete] = useState<FolderRecord | null>(null);
  const [noteToDelete, setNoteToDelete] = useState<NoteRecord | null>(null);
  const [alert, setAlert] = useState<{
    title: string;
    message: string;
    onConfirm?: () => void;
    confirmLabel?: string;
  } | null>(null);

  // 파일 처리 진행 상태
  const [processing, setProcessing] = useState<{ name: string; progress: number } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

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

  // ─── 폴더 생성 ───
  const handleCreateFolder = (name: string, color: string) => {
    createFolder(name, color);
    reload();
    setShowCreateFolder(false);
  };

  // ─── 파일 추가 (로컬 파일 선택 → OCR/PDF → 노트 생성) ───
  const handleAddFileClick = () => {
    if (folders.length === 0) {
      setAlert({
        title: "폴더가 필요해요",
        message: "파일을 추가하려면 먼저 폴더(행사)를 만들어 주세요.",
        confirmLabel: "폴더 만들기",
        onConfirm: () => {
          setAlert(null);
          setShowCreateFolder(true);
        },
      });
      return;
    }
    if (!selectedFolderId) {
      setAlert({
        title: "폴더를 선택해 주세요",
        message: "파일을 어느 폴더에 넣을지 먼저 선택해 주세요. 좌측 메뉴(☰) 또는 위의 폴더 카드를 클릭하세요.",
      });
      return;
    }
    fileInputRef.current?.click();
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0 || !selectedFolderId) return;

    for (const file of files) {
      const ext = "." + (file.name.split(".").pop() || "").toLowerCase();
      setProcessing({ name: file.name, progress: 0 });

      let dataUrl = "";
      try {
        // 5MB 미만만 원본 저장 (localStorage 한계)
        if (file.size <= 5 * 1024 * 1024) {
          dataUrl = await readFileAsDataUrl(file);
        }
      } catch (err) {
        console.warn("[NotesPage] dataUrl 생성 실패:", err);
      }

      let extractedText = "";
      let ocrDone = false;
      try {
        const result = await extractText(file, ext, (p) =>
          setProcessing({ name: file.name, progress: Math.round(p * 100) }),
        );
        extractedText = result.text;
        ocrDone = result.ocrDone;
      } catch (err) {
        console.error("[NotesPage] 텍스트 추출 실패:", err);
      }

      createNote(selectedFolderId, file.name, {
        rawText: extractedText,
        markdown: extractedText, // 초기엔 원본을 그대로 변환내용에 둠 (사용자가 AI 정리 가능)
        fileName: file.name,
        fileSize: file.size,
        mimeType: file.type,
        ocrDone,
        originalDataUrl: dataUrl || undefined,
      });
    }

    setProcessing(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    reload();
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

  // ─── 노트 상세 페이지 진입 ───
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
          aria-label="폴더 메뉴 열기"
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

      {/* 숨겨진 파일 input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,.pdf"
        multiple
        style={{ display: "none" }}
        onChange={handleFileSelected}
      />

      {/* ── 폴더 그리드 ── */}
      <section className={styles.foldersSection}>
        {folders.length === 0 ? (
          <div className={styles.emptyFolders}>
            <p className={styles.emptyTitle}>📁 아직 폴더가 없어요</p>
            <p className={styles.emptyText}>
              첫 행사 폴더를 만들어 자료를 정리해 보세요
            </p>
            <button
              type="button"
              className={styles.emptyCreateBtn}
              onClick={() => setShowCreateFolder(true)}
            >
              + 첫 폴더 만들기
            </button>
          </div>
        ) : (
          <div className={styles.folderGrid}>
            {folders.map((f) => {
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
                    aria-label="폴더 삭제"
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
              <div className={styles.folderAddText}>폴더 추가</div>
            </div>
          </div>
        )}
      </section>

      {/* ── 정렬 바 ── */}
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

      {/* ── 파일 처리 진행 표시 ── */}
      {processing && (
        <div className={styles.processingBar}>
          <span>📄 {processing.name} 처리 중...</span>
          <div className={styles.progressBar}>
            <div
              className={styles.progressFill}
              style={{ width: `${processing.progress}%` }}
            />
          </div>
        </div>
      )}

      {/* ── 노트(파일) 리스트 — 카드형 ── */}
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
                  <div
                    className={styles.fileAccent}
                    style={{ background: folder?.color || "#94a3b8" }}
                  />
                  <div className={styles.fileMain}>
                    <div className={styles.fileName}>{n.title}</div>
                    <div className={styles.fileMeta}>
                      <span>{folder?.name || "기타"}</span>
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
                    {n.ocrDone ? (
                      <span className={[styles.badge, styles.badgeOk].join(" ")}>
                        ● OCR 완료
                      </span>
                    ) : n.fileName ? (
                      <span className={[styles.badge, styles.badgeFail].join(" ")}>
                        ● OCR 실패
                      </span>
                    ) : (
                      <span className={[styles.badge, styles.badgeNote].join(" ")}>
                        ● 노트
                      </span>
                    )}
                    {n.markdown.trim() && (
                      <span className={[styles.badge, styles.badgeOk].join(" ")}>
                        ● 변환됨
                      </span>
                    )}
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
                  <div className={styles.fileChevron}>›</div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ── 햄버거 폴더 드로어 ── */}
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
      />

      {/* ── 모달들 ── */}
      {showAddMenu && (
        <AddMenuModal
          onAddFolder={() => {
            setShowAddMenu(false);
            setShowCreateFolder(true);
          }}
          onAddFile={() => {
            setShowAddMenu(false);
            handleAddFileClick();
          }}
          onClose={() => setShowAddMenu(false)}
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
          title="폴더를 삭제할까요?"
          message={`"${folderToDelete.name}" 폴더와 그 안의 모든 자료가 함께 삭제됩니다. 이 작업은 되돌릴 수 없습니다.`}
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
