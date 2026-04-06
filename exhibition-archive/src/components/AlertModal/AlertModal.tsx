import { useEffect } from "react";
import styles from "./AlertModal.module.css";

export type AlertVariant = "warning" | "error" | "info" | "success";

export type AlertModalProps = {
  /** 모달 종류 */
  variant?: AlertVariant;
  /** 제목 */
  title: string;
  /** 본문 메시지 */
  message: string;
  /** 확인 버튼 라벨 */
  confirmLabel?: string;
  /** 확인 버튼 클릭 (없으면 onClose 호출) */
  onConfirm?: () => void;
  /** 닫기 핸들러 */
  onClose: () => void;
};

const ICONS: Record<AlertVariant, string> = {
  warning: "⚠️",
  error: "🚫",
  info: "ℹ️",
  success: "✅",
};

export function AlertModal({
  variant = "warning",
  title,
  message,
  confirmLabel = "확인",
  onConfirm,
  onClose,
}: AlertModalProps) {
  // ESC 키로 닫기
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  const handleConfirm = () => {
    if (onConfirm) onConfirm();
    else onClose();
  };

  return (
    <div
      className={styles.overlay}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="alert-title"
      onClick={onClose}
    >
      <div
        className={[styles.modal, styles[variant]].join(" ")}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.iconWrap}>
          <span className={styles.icon}>{ICONS[variant]}</span>
        </div>

        <div className={styles.body}>
          <h2 id="alert-title" className={styles.title}>
            {title}
          </h2>
          <p className={styles.message}>{message}</p>
        </div>

        <div className={styles.actions}>
          <button
            type="button"
            className={styles.confirmBtn}
            onClick={handleConfirm}
            autoFocus
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
