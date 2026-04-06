import { useEffect } from "react";
import styles from "./AddMenuModal.module.css";

export type AddMenuModalProps = {
  onAddFolder: () => void;
  onAddFile: () => void;
  onClose: () => void;
};

export function AddMenuModal({ onAddFolder, onAddFile, onClose }: AddMenuModalProps) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" onClick={onClose}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <h2 className={styles.title}>무엇을 추가할까요?</h2>
          <button className={styles.closeBtn} onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </div>

        <div className={styles.options}>
          <button type="button" className={styles.option} onClick={onAddFolder}>
            <div className={styles.optionIcon}>📁</div>
            <div className={styles.optionLabel}>폴더 추가</div>
            <div className={styles.optionDesc}>새 행사·이벤트 폴더 만들기</div>
          </button>

          <button type="button" className={styles.option} onClick={onAddFile}>
            <div className={styles.optionIcon}>📄</div>
            <div className={styles.optionLabel}>파일 추가</div>
            <div className={styles.optionDesc}>이미지·PDF에서 자료 가져오기</div>
          </button>
        </div>
      </div>
    </div>
  );
}
