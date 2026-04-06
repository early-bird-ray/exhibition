import { useEffect } from "react";
import styles from "./AddMenuModal.module.css";

export type AddMenuModalProps = {
  onUploadFolder: () => void;
  onUploadFile: () => void;
  onClose: () => void;
};

export function AddMenuModal({ onUploadFolder, onUploadFile, onClose }: AddMenuModalProps) {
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
          <button type="button" className={styles.option} onClick={onUploadFolder}>
            <div className={styles.optionIcon}>📁</div>
            <div className={styles.optionLabel}>폴더 업로드</div>
            <div className={styles.optionDesc}>내 기기의 폴더 안 파일을 한 번에 가져오기</div>
            <div className={styles.optionNote}>* 보관함으로 생성됩니다</div>
          </button>

          <button type="button" className={styles.option} onClick={onUploadFile}>
            <div className={styles.optionIcon}>📄</div>
            <div className={styles.optionLabel}>파일 업로드</div>
            <div className={styles.optionDesc}>이미지·PDF 파일을 선택해서 가져오기</div>
          </button>
        </div>
      </div>
    </div>
  );
}
