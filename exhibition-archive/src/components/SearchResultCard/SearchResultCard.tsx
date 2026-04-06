import type { MaterialType } from "../../types";
import { MaterialTypeBadge } from "../MaterialTypeBadge/MaterialTypeBadge";
import styles from "./SearchResultCard.module.css";

export type SearchResultCardProps = {
  title: string;
  summary?: string;
  /** 하이라이트가 들어간 HTML 또는 텍스트 (신뢰할 수 있는 소스만 dangerouslySetInnerHTML에 사용) */
  highlightHtml?: string;
  materialType: MaterialType;
  companyName: string;
  eventName: string;
  createdAtLabel: string;
  relevanceScore?: number;
  onViewSource?: () => void;
  onViewOriginal?: () => void;
};

export function SearchResultCard({
  title,
  summary,
  highlightHtml,
  materialType,
  companyName,
  eventName,
  createdAtLabel,
  relevanceScore,
  onViewSource,
  onViewOriginal,
}: SearchResultCardProps) {
  return (
    <article className={styles.card}>
      <div className={styles.top}>
        <div className={styles.titleRow}>
          <h3 className={styles.title}>{title}</h3>
          <MaterialTypeBadge type={materialType} />
        </div>
        {relevanceScore != null && (
          <span className={styles.score} title="관련도">
            관련도 {relevanceScore >= 1
              ? `>${Math.round(relevanceScore * 100)}%`
              : `${Math.round(relevanceScore * 100)}%`}
          </span>
        )}
      </div>
      {highlightHtml ? (
        <p
          className={styles.body}
          // 데모/내부 RAG 하이라이트용 — 외부 입력은 반드시 sanitize 후 사용
          dangerouslySetInnerHTML={{ __html: highlightHtml }}
        />
      ) : (
        <p className={styles.body}>{summary}</p>
      )}
      <div className={styles.footer}>
        <span className={styles.metaInfo}>{eventName} · {companyName} · {createdAtLabel}</span>
        <div className={styles.actions}>
          {onViewSource && (
            <button type="button" className={styles.linkBtn} onClick={onViewSource}>
              AI 마크다운
            </button>
          )}
          {onViewOriginal && (
            <button type="button" className={styles.linkBtnSecondary} onClick={onViewOriginal}>
              원본 보기
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
