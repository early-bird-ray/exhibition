import { useEffect } from "react";
import styles from "./ConfirmModal.module.css";

export type ConfirmVariant = "default" | "danger" | "warning";

export type ConfirmModalProps = {
  /** 모달 종류 (확인 버튼 색에 영향) */
  variant?: ConfirmVariant;
  /** 제목 */
  title: string;
  /** 본문 메시지 */
  message: string;
  /** 확인 버튼 라벨 */
  confirmLabel?: string;
  /** 취소 버튼 라벨 */
  cancelLabel?: string;
  /** 확인 핸들러 */
  onConfirm: () => void;
  /** 취소/닫기 핸들러 */
  onCancel: () => void;
};

const ICONS: Record<ConfirmVariant, string> = {
  default: "❓",
  danger: "⚠️",
  warning: "⚠️",
};

export function ConfirmModal({
  variant = "default",
  title,
  message,
  confirmLabel = "확인",
  cancelLabel = "취소",
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  // ESC 키로 취소
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onCancel]);

  return (
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-title"
      onClick={onCancel}
    >
      <div
        className={[styles.modal, styles[variant]].join(" ")}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.iconWrap}>
          <span className={styles.icon}>{ICONS[variant]}</span>
        </div>

        <div className={styles.body}>
          <h2 id="confirm-title" className={styles.title}>
            {title}
          </h2>
          <p className={styles.message}>{message}</p>
        </div>

        <div className={styles.actions}>
          <button
            type="button"
            className={styles.cancelBtn}
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={styles.confirmBtn}
            onClick={onConfirm}
            autoFocus
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
