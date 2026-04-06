import { useEffect, useState } from "react";
import { FOLDER_COLORS } from "../../lib/notesStore";
import styles from "./CreateFolderModal.module.css";

export type CreateFolderModalProps = {
  onCreate: (name: string, color: string) => void;
  onClose: () => void;
};

export function CreateFolderModal({ onCreate, onClose }: CreateFolderModalProps) {
  const [name, setName] = useState("");
  const [color, setColor] = useState(FOLDER_COLORS[0]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  const handleSubmit = () => {
    if (!name.trim()) return;
    onCreate(name.trim(), color);
  };

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" onClick={onClose}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <h2 className={styles.title}>새 보관함 만들기</h2>
          <button className={styles.closeBtn} onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </div>

        <div className={styles.body}>
          <label className={styles.label}>보관함 이름</label>
          <input
            type="text"
            className={styles.input}
            placeholder="예: 2026 코엑스 IT쇼"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter") handleSubmit();
            }}
          />

          <label className={styles.label}>색상</label>
          <div className={styles.colorGrid}>
            {FOLDER_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className={[styles.colorChip, c === color && styles.colorChipSelected]
                  .filter(Boolean)
                  .join(" ")}
                style={{ background: c }}
                onClick={() => setColor(c)}
                aria-label={`색상 ${c}`}
              />
            ))}
          </div>
        </div>

        <div className={styles.actions}>
          <button className={styles.cancelBtn} onClick={onClose}>
            취소
          </button>
          <button
            className={styles.confirmBtn}
            onClick={handleSubmit}
            disabled={!name.trim()}
          >
            만들기
          </button>
        </div>
      </div>
    </div>
  );
}
