import { useCallback, useEffect, useState } from "react";
import {
  getNote,
  updateNote,
  type FolderRecord,
  type NoteRecord,
} from "../../lib/notesStore";
import { refineText } from "../../lib/llmTextRefiner";
import type { LlmProvider } from "../../types";
import { ConfirmModal } from "../../components/ConfirmModal/ConfirmModal";
import { AlertModal } from "../../components/AlertModal/AlertModal";
import { OriginalPreviewModal } from "../../components/OriginalPreviewModal/OriginalPreviewModal";
import styles from "./NoteDetailPage.module.css";

export type NoteDetailPageProps = {
  noteId: string;
  folders: FolderRecord[];
  onClose: () => void;
  onDeleted: () => void;
};

const DEFAULT_MODELS: Record<LlmProvider, string> = {
  gemini: "gemini-2.0-flash",
  gpt: "gpt-4o-mini",
  claude: "claude-haiku-4-5-20251001",
};

/** 설정 페이지에서 저장한 provider/key 읽기 (localStorage) — Claude 전용 */
function loadProviderKey(): { provider: LlmProvider; apiKey: string } {
  const apiKey = localStorage.getItem("ea-archive:apiKey:claude") || "";
  return { provider: "claude", apiKey };
}

function hasApiKey(): boolean {
  return !!localStorage.getItem("ea-archive:apiKey:claude");
}

/** 요약 전용 — system prompt 없이 직접 호출 */
async function generateSummaryDirect(text: string, apiKey: string): Promise<{ ok: boolean; text?: string; error?: string }> {
  const userPrompt = `다음 텍스트를 한국어로 정확히 3문장 이내로 요약해 주세요.

규칙:
- 한국어로만 작성
- 평문으로만 작성 (마크다운, 목록, 헤딩, 굵게, 기울임 모두 사용 금지)
- "이 파일은 ~", "이 문서는 ~", "이 자료는 ~" 같은 메타 표현 금지
- "OCR", "인식이 어렵다", "텍스트가 흐릿하다", "추출 결과", "garbled", "corrupted", "unrecognizable" 같은 추출 품질 관련 언급 절대 금지
- 영어 응답 금지, 한국어로만
- 본문 핵심 내용만 간결하게 3문장 이내로

텍스트:
${text.slice(0, 4000)}`;

  const body = {
    model: "claude-haiku-4-5-20251001",
    max_tokens: 400,
    messages: [{ role: "user", content: userPrompt }],
  };

  try {
    if (window.eaArchive?.llmRequest) {
      const res = await window.eaArchive.llmRequest({
        url: "https://api.anthropic.com/v1/messages",
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        body,
      });
      if (!res.ok) {
        return { ok: false, error: `Claude API error (${res.status}): ${res.data?.error?.message || JSON.stringify(res.data)}` };
      }
      const content = res.data.content?.[0]?.text?.trim() || "";
      return { ok: true, text: content };
    }
    // 브라우저 fallback (vite proxy 경유)
    const res = await fetch("/anthropic/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      return { ok: false, error: `Claude API error (${res.status}): ${await res.text()}` };
    }
    const data = await res.json();
    return { ok: true, text: data.content?.[0]?.text?.trim() || "" };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function NoteDetailPage({
  noteId,
  folders,
  onClose,
  onDeleted: _onDeleted,
}: NoteDetailPageProps) {
  const [note, setNote] = useState<NoteRecord | null>(null);
  const [title, setTitle] = useState("");
  const [markdown, setMarkdown] = useState("");
  const [summary, setSummary] = useState("");
  const [folderId, setFolderId] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  const [showConfirmClose, setShowConfirmClose] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);

  const [generatingSummary, setGeneratingSummary] = useState(false);
  const [refiningMarkdown, setRefiningMarkdown] = useState(false);
  const [llmError, setLlmError] = useState("");

  const [alert, setAlert] = useState<{ title: string; message: string } | null>(null);

  // 노트 로드
  useEffect(() => {
    const n = getNote(noteId);
    if (!n) {
      onClose();
      return;
    }
    setNote(n);
    setTitle(n.title);
    setMarkdown(n.markdown);
    setSummary(n.summary || "");
    setFolderId(n.folderId);
    setDirty(false);
  }, [noteId, onClose]);

  useEffect(() => {
    if (!note) return;
    const changed =
      title !== note.title ||
      markdown !== (note.markdown || "") ||
      summary !== (note.summary || "") ||
      folderId !== note.folderId;
    setDirty(changed);
  }, [title, markdown, summary, folderId, note]);

  const handleSave = useCallback(() => {
    if (!note) return;
    setSaving(true);
    const updated = updateNote(note.id, {
      title: title.trim() || "제목 없음",
      markdown,
      summary,
      folderId,
    });
    if (updated) {
      setNote(updated);
      setDirty(false);
    }
    setTimeout(() => setSaving(false), 300);
  }, [note, title, markdown, summary, folderId]);

  // Ctrl+S 저장
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault();
        if (dirty) handleSave();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [dirty, handleSave]);

  const handleClose = () => {
    if (dirty) setShowConfirmClose(true);
    else onClose();
  };


  // ── AI 요약 생성 ──
  const handleGenerateSummary = useCallback(async () => {
    if (!note) return;
    const { apiKey } = loadProviderKey();
    if (!apiKey) return;
    const source = note.rawText || markdown;
    if (!source.trim()) return;
    setGeneratingSummary(true);
    setLlmError("");
    try {
      const result = await generateSummaryDirect(source, apiKey);
      if (result.ok && result.text) {
        setSummary(result.text);
        updateNote(note.id, { summary: result.text });
      } else {
        console.error("[summary]", result.error);
        setLlmError(result.error || "요약 생성에 실패했습니다.");
      }
    } catch (err) {
      console.error("[summary]", err);
      setLlmError(err instanceof Error ? err.message : String(err));
    } finally {
      setGeneratingSummary(false);
    }
  }, [note, markdown]);

  // ── AI 변환내용 정리 ──
  const handleRefineMarkdown = useCallback(async () => {
    if (!note) return;
    const { provider, apiKey } = loadProviderKey();
    if (!apiKey) {
      setAlert({
        title: "API 키가 필요해요",
        message: "설정에서 Claude API Key를 먼저 입력해 주세요.",
      });
      return;
    }
    const source = note.rawText || markdown;
    if (!source.trim()) {
      setAlert({
        title: "정리할 내용이 없어요",
        message: "OCR 결과나 본문이 비어 있습니다.",
      });
      return;
    }
    setRefiningMarkdown(true);
    setLlmError("");
    try {
      const result = await refineText({
        provider,
        apiKey,
        model: DEFAULT_MODELS[provider],
        rawText: source,
        fileName: note.fileName || note.title,
      });
      if (result.success) {
        setMarkdown(result.markdown);
        // DB에 즉시 영속 저장 (자동 정리 결과는 dirty로 두지 않음)
        updateNote(note.id, { markdown: result.markdown });
        // note state도 동기화하여 dirty 비교가 정확하게 동작하도록
        setNote((prev) => (prev ? { ...prev, markdown: result.markdown } : prev));
      } else {
        console.error("[refine]", result.error);
        setLlmError(result.error || "AI 정리에 실패했습니다.");
      }
    } catch (err) {
      console.error("[refine]", err);
      setLlmError(err instanceof Error ? err.message : String(err));
    } finally {
      setRefiningMarkdown(false);
    }
  }, [note, markdown]);

  // 노트 진입 시 요약 자동 생성 (이미 있으면 패스)
  useEffect(() => {
    if (!note) return;
    const oldSummary = note.summary || "";
    const looksOld =
      oldSummary.length > 500 ||
      /^[A-Za-z\s]/.test(oldSummary) ||
      oldSummary.includes("##") ||
      oldSummary.includes("**") ||
      /OCR|garbled|corrupted/i.test(oldSummary);
    if (oldSummary && !looksOld) return;
    if (!note.rawText?.trim()) return;
    if (!hasApiKey()) return;
    void handleGenerateSummary();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note?.id]);

  // 노트 진입 시 변환 내용 자동 정리 (이미 있으면 패스)
  useEffect(() => {
    if (!note) return;
    if (note.markdown?.trim()) return; // 이미 변환내용 있음
    if (!note.rawText?.trim()) return;
    if (!hasApiKey()) return;
    void handleRefineMarkdown();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note?.id]);

  if (!note) return null;

  const folder = folders.find((f) => f.id === folderId);

  return (
    <div className={styles.page}>
      {/* ── 헤더 ── */}
      <header className={styles.header}>
        <button
          type="button"
          className={styles.iconBtn}
          onClick={handleClose}
          aria-label="뒤로"
        >
          ←
        </button>
        <div className={styles.headerInfo}>
          <select
            className={styles.folderSelect}
            value={folderId}
            onChange={(e) => setFolderId(e.target.value)}
          >
            <option value="">(보관함 없음)</option>
            {folders.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
        </div>
        <div className={styles.headerActions}>
          {note.fileName && (
            <button
              type="button"
              className={styles.viewOriginalBtn}
              onClick={() => setShowOriginal(true)}
            >
              👁 원본 보기
            </button>
          )}
          <button
            type="button"
            className={styles.saveBtn}
            onClick={handleSave}
            disabled={!dirty || saving}
            aria-label="저장"
            title={dirty ? "저장" : "변경사항 없음"}
          >
            {saving ? "..." : "💾"}
          </button>
        </div>
      </header>

      {/* ── 본문 ── */}
      <div className={styles.body}>
        {/* 제목 (편집 가능) */}
        <input
          type="text"
          className={styles.titleInput}
          placeholder="제목을 입력하세요"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />

        {/* ── 출처 카드 ── */}
        <section className={styles.sourceCard}>
          <h2 className={styles.sectionTitle}>📌 출처</h2>
          <dl className={styles.metaList}>
            {note.fileName && (
              <>
                <dt>파일</dt>
                <dd className={styles.metaCode}>{note.fileName}</dd>
                <dt>형식</dt>
                <dd>
                  <span className={styles.formatBadge}>
                    {(() => {
                      const dot = note.fileName.lastIndexOf(".");
                      const ext = dot === -1 ? "" : note.fileName.slice(dot + 1).toUpperCase();
                      return ext || note.mimeType || "기타";
                    })()}
                  </span>
                </dd>
              </>
            )}
            <dt>제목</dt>
            <dd>{title || "제목 없음"}</dd>
            <dt>보관함</dt>
            <dd>
              {folder ? (
                <>
                  <span
                    className={styles.folderDot}
                    style={{ background: folder.color }}
                  />
                  {folder.name}
                </>
              ) : (
                <span className={styles.metaMuted}>보관함 미지정</span>
              )}
            </dd>
            {note.fileSize !== undefined && (
              <>
                <dt>크기</dt>
                <dd>{(note.fileSize / 1024).toFixed(1)} KB</dd>
              </>
            )}
            <dt>생성일</dt>
            <dd>{formatDateTime(note.createdAt)}</dd>
            {note.fileName && (
              <>
                <dt>OCR</dt>
                <dd>
                  {note.ocrDone ? (
                    <span className={styles.badgeOk}>● 완료</span>
                  ) : (
                    <span className={styles.badgeFail}>● 실패</span>
                  )}
                </dd>
              </>
            )}
          </dl>
        </section>

        {/* ── 요약 카드 ── */}
        <section className={styles.summaryCard}>
          <h2 className={styles.sectionTitle}>✨ 요약</h2>
          {generatingSummary ? (
            <div className={styles.loadingWrap}>
              <div className={styles.loadingLabel}>✨ AI가 요약을 생성하는 중...</div>
              <div className={styles.loadingBar}>
                <div className={styles.loadingBarFill} />
              </div>
            </div>
          ) : summary ? (
            <div className={styles.summaryText}>{summary}</div>
          ) : !hasApiKey() ? (
            <div className={styles.placeholderBox}>
              API키를 연결해주세요. 설정에서 연결 가능합니다.
            </div>
          ) : !note.rawText?.trim() ? (
            <div className={styles.placeholderBox}>
              요약할 내용이 없습니다.
            </div>
          ) : (
            <div className={styles.placeholderBox}>요약 생성 대기 중...</div>
          )}
        </section>

        {/* ── 변환 내용 (편집 가능) ── */}
        <section className={styles.markdownCard}>
          <div className={styles.cardHeader}>
            <h2 className={styles.sectionTitle}>📝 변환 내용</h2>
            <button
              type="button"
              className={styles.smallBtn}
              onClick={handleRefineMarkdown}
              disabled={refiningMarkdown}
            >
              {refiningMarkdown ? "정리중..." : "🤖 AI로 다시 정리"}
            </button>
          </div>
          {refiningMarkdown && (
            <div className={styles.loadingWrap}>
              <div className={styles.loadingLabel}>📝 AI가 내용을 정리하는 중...</div>
              <div className={styles.loadingBar}>
                <div className={styles.loadingBarFill} />
              </div>
            </div>
          )}
          <textarea
            className={styles.editor}
            placeholder={
              hasApiKey()
                ? "AI로 정리한 내용이 여기에 표시됩니다.\n\n위의 'AI로 다시 정리' 버튼을 누르거나 직접 입력해 주세요."
                : "API키를 연결해주세요. 설정에서 연결 가능합니다."
            }
            value={markdown}
            onChange={(e) => setMarkdown(e.target.value)}
          />
        </section>

        {llmError && <div className={styles.errorBox}>⚠ {llmError}</div>}
      </div>

      {/* ── 모달 ── */}
      {showConfirmClose && (
        <ConfirmModal
          variant="warning"
          title="저장이 되지 않았습니다"
          message="저장하지 않은 변경사항이 있습니다. 그래도 나가시겠습니까?"
          confirmLabel="저장 안 하고 나가기"
          cancelLabel="계속 편집"
          onConfirm={() => {
            setShowConfirmClose(false);
            onClose();
          }}
          onCancel={() => setShowConfirmClose(false)}
        />
      )}

      {showOriginal && note.fileName && (
        <OriginalPreviewModal
          fileName={note.fileName}
          mimeType={note.mimeType}
          dataUrl={note.originalDataUrl}
          onClose={() => setShowOriginal(false)}
        />
      )}

      {alert && (
        <AlertModal
          variant="warning"
          title={alert.title}
          message={alert.message}
          onClose={() => setAlert(null)}
        />
      )}
    </div>
  );
}
