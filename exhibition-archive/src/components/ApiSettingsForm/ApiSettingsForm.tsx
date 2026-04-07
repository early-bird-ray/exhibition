import type { LlmProvider, SearchModeKind } from "../../types";
import { StatusBadge } from "../StatusBadge/StatusBadge";
import styles from "./ApiSettingsForm.module.css";

export type ConnectionState = "idle" | "testing" | "success" | "error";

export type ApiSettingsFormProps = {
  provider: LlmProvider;
  onProviderChange: (p: LlmProvider) => void;
  // [변경 2026-04-05] 각 공급자별 키 맵 + 현재 공급자 키
  providerKeys: Record<LlmProvider, string>;
  apiKey: string;
  onApiKeyChange: (provider: LlmProvider, key: string) => void;
  // 각 공급자별 연결 상태
  providerConnectionStates: Record<LlmProvider, { state: ConnectionState; message?: string }>;
  onTestConnection: (provider: LlmProvider) => void;
  chatModel: string;
  embeddingModelLabel?: string;
  searchMode: SearchModeKind;
};

// 공급자별 메타 정보
const PROVIDER_META: Record<LlmProvider, {
  label: string;
  placeholder: string;
  docsUrl: string;
  description: string;
}> = {
  gemini: {
    label: "Google Gemini",
    placeholder: "발급받은 키를 붙여넣기 (저장은 연결 테스트 성공 시)",
    docsUrl: "https://aistudio.google.com/app/apikey",
    description: "무료 1.5M 토큰/월 · 마크다운 변환 추천",
  },
  gpt: {
    label: "OpenAI GPT",
    placeholder: "발급받은 키를 붙여넣기 (저장은 연결 테스트 성공 시)",
    docsUrl: "https://platform.openai.com/api-keys",
    description: "저렴 · 빠른 변환",
  },
  claude: {
    label: "Anthropic Claude",
    placeholder: "발급받은 키를 붙여넣기 (저장은 연결 테스트 성공 시)",
    docsUrl: "https://console.anthropic.com/settings/keys",
    description: "고품질 문서 해석",
  },
};

function maskKey(key: string): string {
  if (!key) return "";
  if (key.length <= 8) return key;
  return `${key.slice(0, 4)}${"·".repeat(Math.min(10, key.length - 8))}${key.slice(-4)}`;
}

function keyFormatOk(provider: LlmProvider, key: string): boolean {
  if (!key) return true;
  if (provider === "gemini") return key.startsWith("AIza");
  if (provider === "gpt") return key.startsWith("sk-");
  if (provider === "claude") return key.startsWith("sk-ant-");
  return true;
}

function keyFormatError(provider: LlmProvider, key: string): string | null {
  if (!key) return null;
  if (provider === "gemini" && !key.startsWith("AIza")) {
    return "⚠️ Gemini 키는 'AIza'로 시작해야 합니다.";
  }
  if (provider === "gpt" && !key.startsWith("sk-")) {
    return "⚠️ OpenAI 키는 'sk-'로 시작해야 합니다.";
  }
  if (provider === "claude" && !key.startsWith("sk-ant-")) {
    return "⚠️ Claude 키는 'sk-ant-'로 시작해야 합니다.";
  }
  return null;
}

export function ApiSettingsForm({
  provider,
  onProviderChange,
  providerKeys,
  apiKey,
  onApiKeyChange,
  providerConnectionStates,
  onTestConnection,
  chatModel,
  embeddingModelLabel,
  searchMode,
}: ApiSettingsFormProps) {
  const currentMeta = PROVIDER_META[provider];
  const currentConn = providerConnectionStates[provider];
  const formatErr = keyFormatError(provider, apiKey);

  return (
    <div className={styles.container}>
      {/* 공급자 선택 탭 */}
      <div className={styles.providerTabs}>
        {(Object.keys(PROVIDER_META) as LlmProvider[])
          .filter((p) => p !== "claude")
          .map((p) => {
          const meta = PROVIDER_META[p];
          const conn = providerConnectionStates[p];
          const hasKey = !!providerKeys[p];
          const isActive = p === provider;
          return (
            <button
              key={p}
              type="button"
              className={[styles.providerTab, isActive && styles.providerTabActive].filter(Boolean).join(" ")}
              onClick={() => onProviderChange(p)}
            >
              <span className={styles.providerTabLabel}>{meta.label}</span>
              {/* 상태 표시 점 */}
              {conn.state === "success" && <span className={styles.dot} data-state="ok" />}
              {conn.state === "error" && <span className={styles.dot} data-state="err" />}
              {hasKey && conn.state === "idle" && <span className={styles.dot} data-state="saved" />}
              {!hasKey && <span className={styles.dot} data-state="empty" />}
            </button>
          );
        })}
      </div>

      {/* 현재 공급자 카드 */}
      <div className={styles.card}>
        <div className={styles.cardHeader}>
          <div className={styles.cardTitleRow}>
            <h3 className={styles.cardTitle}>{currentMeta.label}</h3>
            <span className={styles.cardBadge}>{chatModel}</span>
          </div>
          <p className={styles.cardDesc}>{currentMeta.description}</p>
        </div>

        <div className={styles.field}>
          <label className={styles.label} htmlFor={`k-${provider}`}>
            API Key
          </label>
          <p className={styles.privacyNote}>
            🔒 입력한 API Key는 내 기기에만 저장됩니다.
          </p>
          <div className={styles.keyInputRow}>
            <input
              id={`k-${provider}`}
              className={styles.keyInput}
              type="password"
              autoComplete="off"
              value={apiKey}
              onChange={(e) => onApiKeyChange(provider, e.target.value)}
              placeholder={currentMeta.placeholder}
            />
            <button
              type="button"
              className={styles.testBtn}
              onClick={() => onTestConnection(provider)}
              disabled={!apiKey || currentConn.state === "testing"}
            >
              {currentConn.state === "testing" ? "테스트 중…" : "연결 테스트"}
            </button>
          </div>

          {/* 키 포맷 경고 */}
          {formatErr && <p className={styles.formatErr}>{formatErr}</p>}

          {/* 연결 결과 */}
          {currentConn.state === "success" && (
            <div className={styles.connOkBox}>
              <p className={styles.connOk}>✓ {currentConn.message ?? "연결 성공"}</p>
              <span className={styles.activeBadge}>현재 활성 공급자</span>
            </div>
          )}
          {currentConn.state === "error" && (
            <div className={styles.connErrBox}>
              <p className={styles.connErr}>✗ {currentConn.message ?? "연결 실패"}</p>
              {/* [QA 보완 2026-04-05] 키 패턴 기반 공급자 이동 제안 */}
              {apiKey.startsWith("sk-") && provider === "gemini" && (
                <button 
                  type="button" 
                  className={styles.suggestBtn}
                  onClick={() => onProviderChange(apiKey.startsWith("sk-ant") ? "claude" : "gpt")}
                >
                  {apiKey.startsWith("sk-ant") ? "Anthropic Claude로 전환하기 →" : "OpenAI GPT로 전환하기 →"}
                </button>
              )}
            </div>
          )}

          {/* 키 발급 링크 */}
          {!apiKey && (
            <p className={styles.hint}>
              <a href={currentMeta.docsUrl} target="_blank" rel="noopener noreferrer" className={styles.link}>
                {currentMeta.label} API 키 발급 →
              </a>
            </p>
          )}
          {apiKey && keyFormatOk(provider, apiKey) && (
            <p className={styles.maskedKey}>{maskKey(apiKey)}</p>
          )}
        </div>
      </div>

      {/* 검색 설정 */}
      <div className={styles.searchInfo}>
        <span className={styles.searchLabel}>검색 방식</span>
        <StatusBadge variant={searchMode === "fts" ? "fts" : "vector"} />
        {embeddingModelLabel && provider !== "claude" && (
          <span className={styles.searchEmbed}>임베딩: {embeddingModelLabel}</span>
        )}
      </div>

      {/* 안내 */}
      <p className={styles.note}>
        💾 디폴트 API 키는 없습니다. 「연결 테스트」가 성공하면 해당 키만 브라우저 로컬 저장소(IndexedDB)에
        저장되며, 앱을 다시 열어도 유지됩니다. 공급자를 바꿔도 다른 공급자 키는 그대로입니다.
        ⚠️ Anthropic Claude는 브라우저 CORS 정책상 직접 호출할 수 없어 이 웹 앱에서는 제공되지 않습니다.
      </p>
    </div>
  );
}
