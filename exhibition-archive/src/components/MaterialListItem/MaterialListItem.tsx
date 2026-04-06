import type { MaterialType } from "../../types";
import { MaterialTypeBadge } from "../MaterialTypeBadge/MaterialTypeBadge";
import { StatusBadge } from "../StatusBadge/StatusBadge";
import styles from "./MaterialListItem.module.css";

export type MaterialListItemProps = {
  title: string;
  materialType: MaterialType;
  eventName: string;
  companyName: string;
  createdAtLabel: string;
  ocrOk: boolean;
  embedded: boolean;
  onOpen?: () => void;
  onViewOriginal?: () => void;
  onEdit?: () => void;
};

export function MaterialListItem({
  title,
  materialType,
  eventName,
  companyName,
  createdAtLabel,
  ocrOk,
  embedded,
  onOpen,
  onViewOriginal,
  onEdit,
}: MaterialListItemProps) {
  return (
    <div className={styles.row}>
      <div className={styles.main}>
        <p className={styles.title} title={title}>
          {title}
        </p>
        <p className={styles.sub}>
          <span>{eventName}</span>
          <span aria-hidden>·</span>
          <span>{companyName}</span>
          <span aria-hidden>·</span>
          <time>{createdAtLabel}</time>
        </p>
      </div>
      <div className={styles.badges}>
        <MaterialTypeBadge type={materialType} />
        <StatusBadge variant={ocrOk ? "ocr-done" : "ocr-failed"} />
        <StatusBadge variant={embedded ? "embedded" : "re-embedding"} />
      </div>
      <div className={styles.actions}>
        {onViewOriginal && (
          <button type="button" className={styles.iconBtn} onClick={onViewOriginal} aria-label="원본 파일 열기" title="원본 파일 열기">
            📁
          </button>
        )}
        {onEdit && (
          <button type="button" className={styles.iconBtn} onClick={onEdit} aria-label="삭제" title="삭제">
            ×
          </button>
        )}
        {onOpen && (
          <button type="button" className={styles.iconBtn} onClick={onOpen} aria-label="상세 보기" title="상세 보기">
            〉
          </button>
        )}
      </div>
    </div>
  );
}
