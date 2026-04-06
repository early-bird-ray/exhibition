import type { EmptyStateVariant } from "../../types";
import styles from "./EmptyState.module.css";

const CONTENT: Record<
  EmptyStateVariant,
  { icon: string; title: string; description: string; actionLabel?: string }
> = {
  "no-materials": {
    icon: "📄",
    title: "등록된 자료가 없습니다",
    description: "행사·업체를 선택한 뒤 명함·브로슈어·PDF 등을 추가해 보세요.",
    actionLabel: "자료 추가",
  },
  "no-api-key": {
    icon: "🔑",
    title: "API 키가 필요합니다",
    description: "설정에서 공급자를 선택하고 API 키를 입력한 뒤 연결 테스트를 완료해 주세요.",
    actionLabel: "설정 열기",
  },
  "no-results": {
    icon: "🔎",
    title: "검색 결과가 없습니다",
    description: "다른 키워드나 필터를 시도하거나, 자료가 아직 색인되지 않았을 수 있습니다.",
  },
  "ocr-pending": {
    icon: "⏳",
    title: "OCR 처리 대기 중",
    description: "이미지·스캔 자료는 텍스트 추출이 끝나야 검색에 포함됩니다.",
  },
  "provider-disconnected": {
    icon: "⚠️",
    title: "공급자에 연결되지 않았습니다",
    description: "네트워크와 API 키를 확인한 뒤 연결 테스트를 다시 실행해 주세요.",
    actionLabel: "다시 연결",
  },
};

export type EmptyStateProps = {
  variant: EmptyStateVariant;
  onAction?: () => void;
};

export function EmptyState({ variant, onAction }: EmptyStateProps) {
  const c = CONTENT[variant];
  return (
    <div className={styles.wrap} role="status">
      <span className={styles.icon} aria-hidden>
        {c.icon}
      </span>
      <h3 className={styles.title}>{c.title}</h3>
      <p className={styles.desc}>{c.description}</p>
      {c.actionLabel && onAction && (
        <div className={styles.action}>
          <button type="button" className={styles.actionBtn} onClick={onAction}>
            {c.actionLabel}
          </button>
        </div>
      )}
    </div>
  );
}
