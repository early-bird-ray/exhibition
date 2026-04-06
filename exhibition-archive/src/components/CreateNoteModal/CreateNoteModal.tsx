import { useEffect, useState } from "react";
import type { FolderRecord } from "../../lib/notesStore";
import styles from "./CreateNoteModal.module.css";

export type CreateNoteModalProps = {
  folders: FolderRecord[];
  /** 미리 선택된 폴더 (예: 폴더 안에서 + 누른 경우) */
  initialFolderId?: string;
  /** 노트 생성 */
  onCreate: (folderId: string, title: string) => void;
  /** "새 폴더 만들기" 클릭 시 — 부모가 CreateFolderModal을 띄움 */
  onRequestNewFolder: () => void;
  onClose: () => void;
};

export function CreateNoteModal({
  folders,
  initialFolderId,
  onCreate,
  onRequestNewFolder,
  onClose,
}: CreateNoteModalProps) {
  const [folderId, setFolderId] = useState<string>(
    initialFolderId || folders[0]?.id || "",
  );
  const [title, setTitle] = useState("");

  // 폴더 목록이 늘어나면 (새로 만든 폴더) 자동 선택
  useEffect(() => {
    if (!folderId && folders.length > 0) {
      setFolderId(folders[folders.length - 1].id);
    }
  }, [folders, folderId]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  const canSubmit = !!folderId && !!title.trim();

  const handleSubmit = () => {
    if (!canSubmit) return;
    onCreate(folderId, title.trim());
  };

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" onClick={onClose}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <h2 className={styles.title}>새 자료 추가</h2>
          <button className={styles.closeBtn} onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </div>

        <div className={styles.body}>
          {/* 폴더 선택 */}
          <div className={styles.section}>
            <div className={styles.sectionHeader}>
              <label className={styles.label}>폴더 선택</label>
              <button
                type="button"
                className={styles.newFolderBtn}
                onClick={onRequestNewFolder}
              >
                + 새 폴더
              </button>
            </div>

            {folders.length === 0 ? (
              <div className={styles.emptyFolders}>
                <p className={styles.emptyText}>
                  아직 폴더가 없어요. 먼저 폴더를 만들어 주세요.
                </p>
                <button
                  type="button"
                  className={styles.emptyCreateBtn}
                  onClick={onRequestNewFolder}
                >
                  📁 첫 폴더 만들기
                </button>
              </div>
            ) : (
              <div className={styles.folderGrid}>
                {folders.map((f) => {
                  const selected = f.id === folderId;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      className={[styles.folderChip, selected && styles.folderChipSelected]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={() => setFolderId(f.id)}
                    >
                      <span
                        className={styles.folderDot}
                        style={{ background: f.color }}
                      />
                      <span className={styles.folderName}>{f.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 제목 입력 */}
          <div className={styles.section}>
            <label className={styles.label}>자료 제목</label>
            <input
              type="text"
              className={styles.input}
              placeholder="예: 삼성전자 부스 / LG 디스플레이 / 명함 정리"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSubmit();
              }}
              autoFocus={folders.length > 0}
            />
          </div>
        </div>

        <div className={styles.actions}>
          <button className={styles.cancelBtn} onClick={onClose}>
            취소
          </button>
          <button
            className={styles.confirmBtn}
            onClick={handleSubmit}
            disabled={!canSubmit}
          >
            만들기
          </button>
        </div>
      </div>
    </div>
  );
}
