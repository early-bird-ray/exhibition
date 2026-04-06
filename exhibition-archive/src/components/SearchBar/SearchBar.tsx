import type { LlmProvider, SearchModeKind } from "../../types";
import { StatusBadge } from "../StatusBadge/StatusBadge";
import styles from "./SearchBar.module.css";

const PROVIDER_LABEL: Record<LlmProvider, string> = {
  gpt: "GPT",
  gemini: "Gemini",
  claude: "Claude",
};

function searchModeVariant(mode: SearchModeKind): "vector" | "fts" | "hybrid" {
  if (mode === "vector") return "vector";
  if (mode === "fts") return "fts";
  return "hybrid";
}

export type SearchBarProps = {
  value: string;
  onChange: (v: string) => void;
  onSearch: () => void;
  onFilterClick?: () => void;
  placeholder?: string;
  loading?: boolean;
  /** 결과 없음 등 */
  resultState?: "idle" | "has-results" | "no-results";
  provider: LlmProvider;
  searchMode: SearchModeKind;
};

export function SearchBar({
  value,
  onChange,
  onSearch,
  onFilterClick,
  placeholder = "업체명, 키워드, 자료 내용으로 검색",
  loading,
  resultState = "idle",
  provider,
  searchMode,
}: SearchBarProps) {
  return (
    <div className={styles.wrap}>
      <div className={styles.badges} aria-label="검색·공급자 상태">
        <span className={styles.providerTag}>{PROVIDER_LABEL[provider]}</span>
        <StatusBadge variant={searchModeVariant(searchMode)} />
      </div>
      <div className={styles.row}>
        <div className={[styles.inputWrap, loading && styles.loading].filter(Boolean).join(" ")}>
          <input
            className={styles.input}
            type="search"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            onKeyDown={(e) => {
              if (e.key === "Enter") onSearch();
            }}
            disabled={loading}
            aria-busy={loading}
          />
        </div>
        {onFilterClick && (
          <button type="button" className={styles.btn} onClick={onFilterClick}>
            필터
          </button>
        )}
        <button
          type="button"
          className={[styles.btn, styles.btnPrimary].join(" ")}
          onClick={onSearch}
          disabled={loading}
        >
          {loading ? "검색 중…" : "검색"}
        </button>
      </div>
      {resultState === "no-results" && (
        <p className={[styles.meta, styles.noResult].join(" ")} role="status">
          조건에 맞는 결과가 없습니다. 필터나 검색어를 바꿔 보세요.
        </p>
      )}
    </div>
  );
}
