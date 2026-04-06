import { useCallback, useEffect, useState } from "react";
import {
  deleteNote,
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
  claude: "claude-sonnet-4-20250514",
};

/** 설정 페이지에서 저장한 provider/key 읽기 (localStorage) — Claude 전용 */
function loadProviderKey(): { provider: LlmProvider; apiKey: string } {
  const apiKey = localStorage.getItem("ea-archive:apiKey:claude") || "";
  return { provider: "claude", apiKey };
}

function hasApiKey(): boolean {
  return !!localStorage.getItem("ea-archive:apiKey:claude");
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
  onDeleted,
}: NoteDetailPageProps) {
  const [note, setNote] = useState<NoteRecord | null>(null);
  const [title, setTitle] = useState("");
  const [markdown, setMarkdown] = useState("");
  const [summary, setSummary] = useState("");
  const [folderId, setFolderId] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  const [showConfirmDelete, setShowConfirmDelete] = useState(false);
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

  const handleDelete = () => {
    if (!note) return;
    deleteNote(note.id);
    onDeleted();
  };

  // ── AI 요약 생성 ──
  const handleGenerateSummary = async () => {
    if (!note) return;
    const { provider, apiKey } = loadProviderKey();
    if (!apiKey) {
      setAlert({
        title: "API 키가 필요해요",
        message: "설정 페이지에서 LLM API Key를 먼저 입력해 주세요.",
      });
      return;
    }
    const source = note.rawText || markdown;
    if (!source.trim()) {
      setAlert({
        title: "요약할 내용이 없어요",
        message: "OCR 결과나 변환 내용이 비어 있습니다.",
      });
      return;
    }

    setGeneratingSummary(true);
    setLlmError("");
    try {
      // refineText를 재사용하되, 요약 프롬프트는 raw text 앞에 추가하여 처리
      const summaryRequest = `다음 내용을 한국어로 3~5문장 핵심 요약해 주세요. 불필요한 설명 없이 요약문만 출력하세요.\n\n${source.slice(0, 4000)}`;
      const result = await refineText({
        provider,
        apiKey,
        model: DEFAULT_MODELS[provider],
        rawText: summaryRequest,
        fileName: note.fileName || note.title,
      });
      if (result.success) {
        setSummary(result.markdown);
      } else {
        setLlmError(result.error || "요약 생성에 실패했습니다.");
      }
    } catch (err) {
      setLlmError(err instanceof Error ? err.message : String(err));
    } finally {
      setGeneratingSummary(false);
    }
  };

  // ── AI 마크다운 정리 ──
  const handleRefineMarkdown = async () => {
    if (!note) return;
    const { provider, apiKey } = loadProviderKey();
    if (!apiKey) {
      setAlert({
        title: "API 키가 필요해요",
        message: "설정 페이지에서 LLM API Key를 먼저 입력해 주세요.",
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
      } else {
        setLlmError(result.error || "AI 정리에 실패했습니다.");
      }
    } catch (err) {
      setLlmError(err instanceof Error ? err.message : String(err));
    } finally {
      setRefiningMarkdown(false);
    }
  };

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
          {dirty && <span className={styles.dirtyDot} aria-label="저장 안 됨" />}
          <button
            type="button"
            className={styles.saveBtn}
            onClick={handleSave}
            disabled={!dirty || saving}
          >
            {saving ? "저장중..." : "💾 저장"}
          </button>
          <button
            type="button"
            className={styles.deleteBtn}
            onClick={() => setShowConfirmDelete(true)}
            aria-label="삭제"
          >
            🗑️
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
              </>
            )}
            <dt>제목</dt>
            <dd>{title || "제목 없음"}</dd>
            {folder && (
              <>
                <dt>보관함</dt>
                <dd>
                  <span
                    className={styles.folderDot}
                    style={{ background: folder.color }}
                  />
                  {folder.name}
                </dd>
              </>
            )}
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
              {generatingSummary ? "생성중..." : summary ? "🔄 다시 생성" : "🤖 AI 요약 생성"}
            </button>
          </div>
          {summary ? (
            <div className={styles.summaryText}>{summary}</div>
          ) : (
            <div className={styles.placeholderBox}>
              아직 요약이 없습니다. 위 버튼을 눌러 AI 요약을 생성해 보세요.
            </div>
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
      {showConfirmDelete && (
        <ConfirmModal
          variant="danger"
          title="자료를 삭제할까요?"
          message={`"${title || "제목 없음"}"을(를) 삭제합니다. 이 작업은 되돌릴 수 없습니다.`}
          confirmLabel="삭제"
          onConfirm={handleDelete}
          onCancel={() => setShowConfirmDelete(false)}
        />
      )}

      {showConfirmClose && (
        <ConfirmModal
          variant="warning"
          title="저장하지 않은 변경사항이 있어요"
          message="저장하지 않고 나가면 변경사항이 사라집니다."
          confirmLabel="저장 안 함"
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
