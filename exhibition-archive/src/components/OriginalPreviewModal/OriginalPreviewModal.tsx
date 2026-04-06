import { useEffect } from "react";
import styles from "./OriginalPreviewModal.module.css";

export type OriginalPreviewModalProps = {
  fileName: string;
  mimeType?: string;
  dataUrl?: string;
  onClose: () => void;
};

export function OriginalPreviewModal({
  fileName,
  mimeType,
  dataUrl,
  onClose,
}: OriginalPreviewModalProps) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  const isImage = mimeType?.startsWith("image/");
  const isPdf = mimeType === "application/pdf";

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" onClick={onClose}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <h2 className={styles.title}>📄 {fileName}</h2>
          <button className={styles.closeBtn} onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </div>

        <div className={styles.body}>
          {!dataUrl ? (
            <div className={styles.empty}>
              원본 데이터가 저장되어 있지 않습니다.
              <br />
              파일을 다시 추가해 주세요.
            </div>
          ) : isImage ? (
            <img src={dataUrl} alt={fileName} className={styles.image} />
          ) : isPdf ? (
            <iframe src={dataUrl} title={fileName} className={styles.pdf} />
          ) : (
            <div className={styles.empty}>
              미리보기를 지원하지 않는 파일 형식입니다.
              <br />
              <a
                href={dataUrl}
                download={fileName}
                className={styles.downloadLink}
              >
                ⬇ 다운로드
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
