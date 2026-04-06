import { useEffect, useState } from "react";
import type { FolderRecord } from "../../lib/notesStore";
import styles from "./PickFolderModal.module.css";

export type PickFolderModalProps = {
  title?: string;
  folders: FolderRecord[];
  onPick: (folderId: string) => void;
  onRequestNewFolder: () => void;
  onClose: () => void;
};

export function PickFolderModal({
  title = "어느 보관함에 저장할까요?",
  folders,
  onPick,
  onRequestNewFolder,
  onClose,
}: PickFolderModalProps) {
  const [selected, setSelected] = useState<string>(folders[0]?.id || "");

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  const canSubmit = !!selected;

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" onClick={onClose}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <h2 className={styles.title}>{title}</h2>
          <button className={styles.closeBtn} onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </div>

        <div className={styles.body}>
          {folders.length === 0 ? (
            <div className={styles.empty}>
              <p>아직 보관함이 없어요.</p>
              <button
                type="button"
                className={styles.newFolderBtn}
                onClick={onRequestNewFolder}
              >
                + 새 보관함 만들기
              </button>
            </div>
          ) : (
            <>
              <div className={styles.list}>
                {folders.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={[
                      styles.item,
                      f.id === selected && styles.itemSelected,
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={() => setSelected(f.id)}
                  >
                    <span className={styles.dot} style={{ background: f.color }} />
                    <span className={styles.name}>{f.name}</span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                className={styles.newFolderBtn}
                onClick={onRequestNewFolder}
              >
                + 새 보관함 만들기
              </button>
            </>
          )}
        </div>

        <div className={styles.actions}>
          <button className={styles.cancelBtn} onClick={onClose}>
            취소
          </button>
          <button
            className={styles.confirmBtn}
            disabled={!canSubmit}
            onClick={() => onPick(selected)}
          >
            저장
          </button>
        </div>
      </div>
    </div>
  );
}
