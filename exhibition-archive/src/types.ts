/** LLM 공급자 (조사 문서 기준) */
export type LlmProvider = "gpt" | "gemini" | "claude";

/** 검색 모드 표시용 */
export type SearchModeKind = "vector" | "fts" | "hybrid";

/** 자료 유형 */
export type MaterialType = "business_card" | "brochure" | "memo" | "pdf";

/** 상태 배지 변형 */
export type StatusBadgeVariant =
  | "connected"
  | "not-connected"
  | "vector"
  | "fts"
  | "hybrid"
  | "ocr-done"
  | "ocr-failed"
  | "embedded"
  | "re-embedding"
  | "cost-warning"
  | "info";

/** Empty State 변형 */
export type EmptyStateVariant =
  | "no-materials"
  | "no-api-key"
  | "no-results"
  | "ocr-pending"
  | "provider-disconnected"

