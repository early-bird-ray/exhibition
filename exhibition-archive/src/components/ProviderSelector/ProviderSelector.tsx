import type { LlmProvider } from "../../types";
import { StatusBadge } from "../StatusBadge/StatusBadge";
import styles from "./ProviderSelector.module.css";

const OPTIONS: {
  id: LlmProvider;
  name: string;
  capabilities: string;
  searchLabel: string;
  mode: "vector" | "fts";
}[] = [
  {
    id: "gpt",
    name: "GPT",
    capabilities: "임베딩 + 답변",
    searchLabel: "Vector",
    mode: "vector",
  },
  {
    id: "gemini",
    name: "Gemini",
    capabilities: "임베딩 + 답변",
    searchLabel: "Vector",
    mode: "vector",
  },
  {
    id: "claude",
    name: "Claude",
    capabilities: "답변 + FTS 검색",
    searchLabel: "FTS",
    mode: "fts",
  },
];

export type ProviderSelectorProps = {
  value: LlmProvider;
  onChange: (p: LlmProvider) => void;
  idPrefix?: string;
};

export function ProviderSelector({ value, onChange, idPrefix = "provider" }: ProviderSelectorProps) {
  return (
    <div className={styles.wrap}>
      <div className={styles.label} id={`${idPrefix}-label`}>
        LLM 공급자
      </div>
      <div
        className={styles.grid}
        role="radiogroup"
        aria-labelledby={`${idPrefix}-label`}
      >
        {OPTIONS.map((opt) => {
          const active = value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={active}
              className={[styles.option, active && styles.optionActive].filter(Boolean).join(" ")}
              onClick={() => onChange(opt.id)}
            >
              <span className={styles.name}>{opt.name}</span>
              <span className={styles.capabilities}>{opt.capabilities}</span>
              <span className={styles.searchMode}>
                {opt.mode === "vector" ? (
                  <StatusBadge variant="vector" />
                ) : (
                  <StatusBadge variant="fts" />
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
