import { useCallback, useEffect, useState } from "react";
import {
  getNote,
  updateNote,
  type FolderRecord,
  type NoteRecord,
} from "../../lib/notesStore";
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


/** 설정 페이지에서 저장한 provider/key 읽기 (localStorage) — Claude 전용 */
function loadProviderKey(): { provider: LlmProvider; apiKey: string } {
  const apiKey = localStorage.getItem("ea-archive:apiKey:claude") || "";
  return { provider: "claude", apiKey };
}

function hasApiKey(): boolean {
  return !!localStorage.getItem("ea-archive:apiKey:claude");
}

const FORBIDDEN_WORDS = [
  "죄송", "불가능", "어렵", "OCR", "인식",
  "추출", "garbled", "corrupted", "unrecognizable",
  "unable", "cannot", "impossible", "sorry",
];

function looksLikeRefusal(s: string): boolean {
  const lower = s.toLowerCase();
  return FORBIDDEN_WORDS.some((w) => lower.includes(w.toLowerCase()));
}

/** dataUrl을 base64 부분만 분리 */
function parseDataUrl(dataUrl: string): { mediaType: string; base64: string } | null {
  const m = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!m) return null;
  return { mediaType: m[1], base64: m[2] };
}

/** Claude Vision으로 이미지 직접 분석 (요약 또는 마크다운 변환) */
async function callClaudeVision(
  dataUrl: string,
  apiKey: string,
  task: "summary" | "refine",
): Promise<{ ok: boolean; text?: string; error?: string }> {
  const parsed = parseDataUrl(dataUrl);
  if (!parsed) return { ok: false, error: "이미지 데이터 형식 오류" };

  const userText =
    task === "summary"
      ? `이 이미지를 한국어로 3문장 이내 평문 요약해 주세요.

규칙:
- 한국어로만 작성. 영어 응답 금지.
- 마크다운, 헤딩, 목록, 굵게 사용 금지
- "이 사진은", "이 이미지는" 같은 메타 표현 금지
- "OCR", "인식 어렵" 같은 단어 금지
- 요약문만 출력`
      : `이 이미지의 내용을 한국어 마크다운으로 정리해 주세요. 명함이면 표 형식(회사명/이름/전화/이메일/주소 등)으로, 그 외는 헤딩과 목록을 적절히 사용. 한국어로만 작성하고 OCR 품질 관련 메모 금지.`;

  const body = {
    model: "claude-haiku-4-5-20251001",
    max_tokens: 2000,
    messages: [
      {
        role: "user",
        content: [
          {
            type: "image",
            source: {
              type: "base64",
              media_type: parsed.mediaType,
              data: parsed.base64,
            },
          },
          { type: "text", text: userText },
        ],
      },
    ],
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
        return {
          ok: false,
          error: `Claude Vision error (${res.status}): ${res.data?.error?.message || JSON.stringify(res.data)}`,
        };
      }
      return { ok: true, text: res.data.content?.[0]?.text?.trim() || "" };
    }
    const res = await fetch("/api/anthropic/v1/messages", {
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
      return { ok: false, error: `Claude Vision error (${res.status}): ${await res.text()}` };
    }
    const data = await res.json();
    return { ok: true, text: data.content?.[0]?.text?.trim() || "" };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** 변환 내용 정리 전용 — 한국어 강제, 명함/브로슈어 등 자동 분류 */
async function refineMarkdownDirect(
  text: string,
  fileName: string,
  apiKey: string,
): Promise<{ ok: boolean; text?: string; error?: string }> {
  // 명함 추정: 전화번호 + 이메일 패턴이 있고 짧은 문서
  const hasPhone = /\d{2,3}[-.\s]?\d{3,4}[-.\s]?\d{4}/.test(text);
  const hasEmail = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/.test(text);
  const isShort = text.length < 800;
  const isBusinessCard = (hasPhone || hasEmail) && isShort;

  const businessCardGuide = `이 자료는 명함입니다. 다음 형식의 한국어 마크다운 표로 정리하세요:

| 항목 | 내용 |
|------|------|
| 회사명 | ... |
| 부서 | ... |
| 직함 | ... |
| 이름 (한글) | ... |
| 이름 (영문) | ... |
| 전화 | ... |
| 휴대폰 | ... |
| 팩스 | ... |
| 이메일 | ... |
| 주소 | ... |
| 웹사이트 | ... |

규칙:
- 인식되지 않은 항목은 "-" 로 표시
- 각 항목은 인식된 그대로 적되, 명백한 OCR 오류는 자연스럽게 보정
- 표 외 다른 설명, 메모, 머리말, 꼬리말 모두 금지
- 영어 응답 절대 금지, 한국어로만 작성`;

  const generalGuide = `다음은 한국 전시회·박람회에서 수집한 자료(브로슈어/팸플릿/카탈로그/메모)입니다.
이 자료를 한국어 마크다운으로 깔끔하게 정리하세요.

규칙:
- 한국어로만 작성. 영어 응답 절대 금지.
- 마크다운 헤딩(#, ##), 표, 목록(-)을 적절히 사용
- 회사명/제품명은 **굵게**
- 연락처(전화·이메일·주소)가 있으면 별도 섹션으로 정리
- 추출 오류, OCR 품질, 인식 불가, "Note", "Note:", "OCR quality" 같은 메타 코멘트 절대 금지
- 결과 마크다운 외 부가 설명 금지`;

  const userPrompt = `${isBusinessCard ? businessCardGuide : generalGuide}

파일명: ${fileName}

원본 텍스트:
${text.slice(0, 6000)}`;

  const body = {
    model: "claude-haiku-4-5-20251001",
    max_tokens: 2000,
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
        return {
          ok: false,
          error: `Claude API error (${res.status}): ${res.data?.error?.message || JSON.stringify(res.data)}`,
        };
      }
      return { ok: true, text: res.data.content?.[0]?.text?.trim() || "" };
    }
    const res = await fetch("/api/anthropic/v1/messages", {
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

/** 요약 전용 — system prompt 없이 직접 호출 */
async function generateSummaryDirect(text: string, apiKey: string): Promise<{ ok: boolean; text?: string; error?: string }> {
  const userPrompt = `당신은 한국어 짧은 요약 도우미입니다.

절대 규칙 (어기면 안 됨):
1. 한국어로만 작성. 영어 응답 절대 금지.
2. 평문 3문장 이내로만 작성. 마크다운, 헤딩(#), 목록(-), 굵게(**), 기울임(*) 모두 금지.
3. "이 파일은", "이 문서는", "이 자료는" 같은 메타 표현으로 시작 금지.
4. 텍스트가 깨졌거나 알아보기 어려워도 그 사실을 절대 언급하지 마세요. "죄송", "불가능", "어렵", "OCR", "인식", "추출" 같은 단어 절대 사용 금지.
5. 텍스트가 매우 깨져있다면 알아볼 수 있는 단어 1~2개만으로라도 추측해서 한 문장으로 요약하세요. 거부하거나 사과하지 마세요.
6. 요약문 외 부가 설명, 머리말, 꼬리말 모두 금지. 요약문 텍스트만 출력.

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
    const res = await fetch("/api/anthropic/v1/messages", {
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
    if (!apiKey) {
      setAlert({
        title: "API 키가 필요해요",
        message: "설정에서 Claude API Key를 먼저 입력해 주세요.",
      });
      return;
    }
    const source = note.rawText || markdown;
    const canUseVision =
      !!note.originalDataUrl && (note.mimeType?.startsWith("image/") ?? false);
    if (!source.trim() && !canUseVision) {
      setAlert({
        title: "요약할 내용이 없어요",
        message: "OCR 결과가 없고 원본 이미지도 저장되지 않았습니다.",
      });
      return;
    }
    setGeneratingSummary(true);
    setLlmError("");
    try {
      // 텍스트가 충분하면 텍스트 기반, 없으면 Vision API 직접 사용
      const result =
        source.trim().length > 20
          ? await generateSummaryDirect(source, apiKey)
          : await callClaudeVision(note.originalDataUrl!, apiKey, "summary");
      if (result.ok && result.text && !looksLikeRefusal(result.text)) {
        setSummary(result.text);
        updateNote(note.id, { summary: result.text });
      } else if (result.ok && result.text) {
        // 거부 응답 — 한 번 더 강하게 재시도
        console.warn("[summary] 거부 감지, 재시도", result.text);
        const retry = await generateSummaryDirect(
          "(반드시 한국어 평문 한 문장으로만 답하세요. 거부 금지.)\n\n" + source,
          apiKey,
        );
        const finalText =
          retry.ok && retry.text && !looksLikeRefusal(retry.text)
            ? retry.text
            : "내용 일부를 인식했으나 자동 요약이 어려워 원본 텍스트를 확인해 주세요.";
        setSummary(finalText);
        updateNote(note.id, { summary: finalText });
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
    const { apiKey } = loadProviderKey();
    if (!apiKey) {
      setAlert({
        title: "API 키가 필요해요",
        message: "설정에서 Claude API Key를 먼저 입력해 주세요.",
      });
      return;
    }
    const source = note.rawText || markdown;
    const canUseVision =
      !!note.originalDataUrl && (note.mimeType?.startsWith("image/") ?? false);
    if (!source.trim() && !canUseVision) {
      setAlert({
        title: "정리할 내용이 없어요",
        message: "OCR 결과가 없고 원본 이미지도 저장되지 않았습니다.",
      });
      return;
    }
    setRefiningMarkdown(true);
    setLlmError("");
    try {
      const result =
        source.trim().length > 20
          ? await refineMarkdownDirect(source, note.fileName || note.title, apiKey)
          : await callClaudeVision(note.originalDataUrl!, apiKey, "refine");
      if (result.ok && result.text) {
        // 영어 응답 감지 — 알파벳 비율이 50% 이상이면 거부
        const alphaRatio =
          (result.text.match(/[A-Za-z]/g) || []).length / result.text.length;
        if (alphaRatio > 0.5) {
          console.warn("[refine] 영어 응답 감지, 재시도");
          const retry = await refineMarkdownDirect(
            "(반드시 한국어로만 응답하세요. 영어 사용 금지.)\n\n" + source,
            note.fileName || note.title,
            apiKey,
          );
          const finalText = retry.ok && retry.text ? retry.text : result.text;
          setMarkdown(finalText);
          updateNote(note.id, { markdown: finalText });
          if (finalText) setNote((prev) => (prev ? { ...prev, markdown: finalText } : prev));
        } else {
          const t = result.text;
          setMarkdown(t);
          updateNote(note.id, { markdown: t });
          setNote((prev) => (prev ? { ...prev, markdown: t } : prev));
        }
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

  // 노트 진입 시: 요약/변환내용은 처음 한 번만 자동 생성. 이미 저장돼 있으면 절대 재실행 안 함.
  useEffect(() => {
    if (!note) return;
    if (!hasApiKey()) return;
    if (!note.rawText?.trim()) return;
    // 이미 요약/변환내용이 저장돼 있으면 그대로 유지 (자동 재실행 금지)
    if (note.summary && note.markdown) return;
    if (!note.summary) void handleGenerateSummary();
    if (!note.markdown) void handleRefineMarkdown();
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
              aria-label="원본 보기"
              title="원본 보기"
            >
              👁<span className={styles.viewOriginalLabel}> 원본 보기</span>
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
          <div className={styles.cardHeader}>
            <h2 className={styles.sectionTitle}>✨ 요약</h2>
            <button
              type="button"
              className={styles.smallBtn}
              onClick={handleGenerateSummary}
              disabled={generatingSummary}
            >
              {generatingSummary ? "생성중..." : "🔄 다시 생성"}
            </button>
          </div>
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
