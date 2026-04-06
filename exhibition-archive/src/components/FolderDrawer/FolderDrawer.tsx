import { useEffect } from "react";
import type { FolderRecord } from "../../lib/notesStore";
import styles from "./FolderDrawer.module.css";

export type FolderDrawerProps = {
  open: boolean;
  folders: FolderRecord[];
  selectedFolderId: string | null;
  noteCounts: Record<string, number>;
  onSelectFolder: (folderId: string | null) => void;
  onClose: () => void;
  onCreateFolder: () => void;
  onOpenSettings: () => void;
};

export function FolderDrawer({
  open,
  folders,
  selectedFolderId,
  noteCounts,
  onSelectFolder,
  onClose,
  onCreateFolder,
  onOpenSettings,
}: FolderDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <>
      <div className={styles.backdrop} onClick={onClose} />
      <aside className={styles.drawer} role="dialog" aria-label="아카이브 목록">
        <div className={styles.header}>
          <h2 className={styles.title}>📁 아카이브</h2>
          <button className={styles.closeBtn} onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </div>

        <button
          type="button"
          className={[styles.item, selectedFolderId === null && styles.itemSelected]
            .filter(Boolean)
            .join(" ")}
          onClick={() => {
            onSelectFolder(null);
            onClose();
          }}
        >
          <span className={styles.itemDot} style={{ background: "#94a3b8" }} />
          <span className={styles.itemName}>전체</span>
          <span className={styles.itemCount}>
            {Object.values(noteCounts).reduce((a, b) => a + b, 0)}
          </span>
        </button>

        <div className={styles.divider} />

        <div className={styles.list}>
          {folders.length === 0 ? (
            <p className={styles.emptyText}>보관함이 없어요</p>
          ) : (
            folders.map((f) => {
              const selected = f.id === selectedFolderId;
              return (
                <button
                  key={f.id}
                  type="button"
                  className={[styles.item, selected && styles.itemSelected]
                    .filter(Boolean)
                    .join(" ")}
                  onClick={() => {
                    onSelectFolder(f.id);
                    onClose();
                  }}
                >
                  <span className={styles.itemDot} style={{ background: f.color }} />
                  <span className={styles.itemName}>{f.name}</span>
                  <span className={styles.itemCount}>{noteCounts[f.id] ?? 0}</span>
                </button>
              );
            })
          )}
        </div>

        <button type="button" className={styles.addBtn} onClick={onCreateFolder}>
          + 새 보관함
        </button>

        <div className={styles.divider} />

        <button
          type="button"
          className={styles.settingsBtn}
          onClick={() => {
            onClose();
            onOpenSettings();
          }}
        >
          <span>⚙️</span>
          <span>설정</span>
        </button>
      </aside>
    </>
  );
}
