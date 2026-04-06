import type { StatusBadgeVariant } from "../../types";
import styles from "./StatusBadge.module.css";

const LABELS: Record<StatusBadgeVariant, string> = {
  connected: "연결됨",
  "not-connected": "미연결",
  vector: "Vector 검색",
  fts: "FTS 검색",
  hybrid: "하이브리드",
  "ocr-done": "OCR 완료",
  "ocr-failed": "OCR 실패",
  embedded: "임베딩됨",
  "re-embedding": "재임베딩 필요",
  "cost-warning": "비용 주의",
  info: "안내",
};

const variantClass: Record<StatusBadgeVariant, string> = {
  connected: styles.connected,
  "not-connected": styles.notConnected,
  vector: styles.vector,
  fts: styles.fts,
  hybrid: styles.hybrid,
  "ocr-done": styles.ocrDone,
  "ocr-failed": styles.ocrFailed,
  embedded: styles.embedded,
  "re-embedding": styles.reEmbedding,
  "cost-warning": styles.costWarning,
  info: styles.info,
};

export type StatusBadgeProps = {
  variant: StatusBadgeVariant;
  children?: React.ReactNode;
  className?: string;
};

export function StatusBadge({ variant, children, className }: StatusBadgeProps) {
  return (
    <span
      className={[styles.badge, variantClass[variant], className].filter(Boolean).join(" ")}
      role="status"
    >
      <span className={styles.dot} aria-hidden />
      {children ?? LABELS[variant]}
    </span>
  );
}
