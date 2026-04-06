import type { MaterialType, SearchModeKind } from "../../types";
import { MaterialTypeBadge } from "../MaterialTypeBadge/MaterialTypeBadge";
import { StatusBadge } from "../StatusBadge/StatusBadge";
import styles from "./SourceCitationPanel.module.css";

/** exhibition_archive 문서의 메타데이터 필수값 정렬 */
export type SourceCitationPanelProps = {
  sourceFile: string;
  materialType: MaterialType;
  eventIdLabel: string;
  companyIdLabel: string;
  createdAtLabel: string;
  tags?: string[];
  extractedText: string;
  searchMode: SearchModeKind;
  relatedSnippet?: string;
};

function modeVariant(m: SearchModeKind): "vector" | "fts" | "hybrid" {
  if (m === "vector") return "vector";
  if (m === "fts") return "fts";
  return "hybrid";
}

export function SourceCitationPanel({
  sourceFile,
  materialType,
  eventIdLabel,
  companyIdLabel,
  createdAtLabel,
  tags = [],
  extractedText,
  searchMode,
  relatedSnippet,
}: SourceCitationPanelProps) {
  return (
    <aside className={styles.panel} aria-label="출처 상세">
      <div className={styles.header}>
        <h2 className={styles.heading}>출처</h2>
        <StatusBadge variant={modeVariant(searchMode)} />
      </div>

      <dl className={styles.meta}>
        <dt>파일</dt>
        <dd className={styles.mono} title={sourceFile}>
          {sourceFile}
        </dd>
        <dt>유형</dt>
        <dd>
          <MaterialTypeBadge type={materialType} />
        </dd>
        <dt>행사</dt>
        <dd>{eventIdLabel}</dd>
        <dt>업체</dt>
        <dd>{companyIdLabel}</dd>
        <dt>생성일</dt>
        <dd>
          <time>{createdAtLabel}</time>
        </dd>
        {tags.length > 0 && (
          <>
            <dt>태그</dt>
            <dd>{tags.join(", ")}</dd>
          </>
        )}
      </dl>

      {relatedSnippet && (
        <div className={styles.block}>
          <h3 className={styles.blockTitle}>관련 문단</h3>
          <p className={styles.extracted}>{relatedSnippet}</p>
        </div>
      )}

      <div className={styles.block}>
        <h3 className={styles.blockTitle}>추출 텍스트</h3>
        <pre className={styles.extracted}>{extractedText}</pre>
      </div>
    </aside>
  );
}
