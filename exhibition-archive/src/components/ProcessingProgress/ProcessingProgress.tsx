import { StatusBadge } from "../StatusBadge/StatusBadge";
import styles from "./ProcessingProgress.module.css";

export type ProcessingProgressProps = {
  progress: number;
  currentFileName: string;
  remainingCount: number;
  costHint?: string;
  onStop?: () => void;
  onRetry?: () => void;
};

export function ProcessingProgress({
  progress,
  currentFileName,
  remainingCount,
  costHint,
  onStop,
  onRetry,
}: ProcessingProgressProps) {
  const pct = Math.max(0, Math.min(100, Math.round(progress * 100)));
  return (
    <div className={styles.wrap} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className={styles.top}>
        <span>재임베딩 / 처리 중</span>
        <StatusBadge variant="re-embedding" />
      </div>
      <p className={styles.file} title={currentFileName}>
        {currentFileName}
      </p>
      <div className={styles.barTrack}>
        <div className={styles.barFill} style={{ width: `${pct}%` }} />
      </div>
      <div className={styles.meta}>
        <span>남은 작업 약 {remainingCount}건</span>
        {costHint && (
          <>
            <StatusBadge variant="cost-warning" />
            <span>{costHint}</span>
          </>
        )}
      </div>
      <div className={styles.actions}>
        {onStop && (
          <button type="button" className={[styles.btn, styles.btnDanger].join(" ")} onClick={onStop}>
            중지
          </button>
        )}
        {onRetry && (
          <button type="button" className={styles.btn} onClick={onRetry}>
            다시 시도
          </button>
        )}
      </div>
    </div>
  );
}
