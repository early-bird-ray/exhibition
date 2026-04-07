import { useEffect, useState } from "react";
import styles from "./NotesSettingsPage.module.css";

const STORAGE_KEY = "ea-archive:apiKey:claude";

export type NotesSettingsPageProps = {
  onClose: () => void;
};

export function NotesSettingsPage({ onClose }: NotesSettingsPageProps) {
  const [apiKey, setApiKey] = useState("");
  const [savedMsg, setSavedMsg] = useState("");

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY) || "";
    setApiKey(stored);
  }, []);

  const handleSave = () => {
    localStorage.setItem(STORAGE_KEY, apiKey.trim());
    localStorage.setItem("ea-archive:provider", "claude");
    setSavedMsg("✅ 저장되었습니다");
    setTimeout(() => setSavedMsg(""), 2000);
  };

  const handleClear = () => {
    localStorage.removeItem(STORAGE_KEY);
    setApiKey("");
    setSavedMsg("🗑 키가 삭제되었습니다");
    setTimeout(() => setSavedMsg(""), 2000);
  };

  const isValid = !apiKey || apiKey.startsWith("sk-ant-");

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <button
          type="button"
          className={styles.iconBtn}
          onClick={onClose}
          aria-label="뒤로"
        >
          ←
        </button>
        <h1 className={styles.title}>설정</h1>
      </header>

      <div className={styles.body}>
        <section className={styles.card}>
          <h2 className={styles.cardTitle}>🔑 Anthropic Claude API</h2>
          <p className={styles.cardDesc}>
            AI 요약·변환 기능을 사용하려면 Claude API 키가 필요합니다.
            <br />
            발급:{" "}
            <a
              href="https://console.anthropic.com/settings/keys"
              target="_blank"
              rel="noreferrer"
              className={styles.link}
            >
              console.anthropic.com/settings/keys
            </a>
          </p>

          <label className={styles.label}>API Key</label>
          <p className={styles.privacyNote}>
            🔒 입력한 API Key는 내 기기에만 저장됩니다.
          </p>
          <input
            type="password"
            className={styles.input}
            placeholder="sk-ant-..."
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
          />
          {!isValid && (
            <p className={styles.warning}>
              ⚠ Claude API 키는 sk-ant- 으로 시작합니다.
            </p>
          )}

          <div className={styles.actions}>
            <button
              type="button"
              className={styles.clearBtn}
              onClick={handleClear}
              disabled={!apiKey}
            >
              삭제
            </button>
            <button
              type="button"
              className={styles.saveBtn}
              onClick={handleSave}
              disabled={!apiKey || !isValid}
            >
              저장
            </button>
          </div>

          {savedMsg && <p className={styles.savedMsg}>{savedMsg}</p>}
        </section>
      </div>
    </div>
  );
}
