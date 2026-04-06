import { useState, useEffect, useCallback } from "react";
import type { LlmProvider } from "../../types";
import styles from "./SaveMarkdownModal.module.css";

export type SaveMarkdownModalProps = {
  /** 생성된 AI 마크다운 */
  aiMarkdown: string;
  /** 원본 자료 ID */
  originalMaterialId?: string;
  /** 원본 파일명 */
  originalFileName?: string;
  /** 현재 공급자 */
  provider: LlmProvider;
  /** API 키 */
  apiKey: string;
  /** 현재 선택된 카테고리 (recommendedCategory) */
  category: string;
  /** 카테고리 변경 핸들러 */
  onCategoryChange: (category: string) => void;
  /** 저장 확정 핸들러 */
  onSave: () => void;
  /** 삭제 핸들러 */
  onDiscard: () => void;
  /** 모달 닫기 (저장 안 함, 마크다운은 유지) */
  onClose: () => void;
};

type Category = { id: string; label: string };

const CATEGORY_ICONS: Record<string, string> = {
  AI_IT: "🤖",
  semiconductor: "💾",
  automotive: "🚗",
  display: "🖥️",
  healthcare: "🏥",
  manufacturing: "🏭",
  energy: "⚡",
  robotics: "🦾",
  network: "🌐",
  etc: "📄",
};

export function SaveMarkdownModal({
  aiMarkdown,
  originalMaterialId: _originalMaterialId,
  originalFileName,
  provider,
  apiKey,
  category,
  onCategoryChange,
  onSave,
  onDiscard,
  onClose,
}: SaveMarkdownModalProps) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [recommendedCategory, setRecommendedCategory] = useState<string>(category);
  const [isRecommending, setIsRecommending] = useState(false);
  const [recommendError, setRecommendError] = useState<string>("");

  // 카테고리 목록 로드
  useEffect(() => {
    if (!window.eaArchive) return;
    window.eaArchive.savedMdCategories().then(setCategories);
  }, []);

  // LLM 카테고리 추천
  const handleRecommend = useCallback(async () => {
    if (!apiKey || !window.eaArchive) return;
    setIsRecommending(true);
    setRecommendError("");

    try {
      // 1. 추천 프롬프트 생성
      const prompt = await window.eaArchive.savedMdBuildRecommendPrompt(aiMarkdown);

      // 2. LLM 호출
      let response;
      if (provider === "gemini") {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { maxOutputTokens: 20, temperature: 0.1 },
            }),
          }
        );
        const data = await res.json();
        response = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
      } else if (provider === "gpt") {
        const res = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model: "gpt-4o-mini",
            messages: [{ role: "user", content: prompt }],
            max_tokens: 20,
            temperature: 0.1,
          }),
        });
        const data = await res.json();
        response = data.choices?.[0]?.message?.content?.trim() || "";
      } else {
        // Claude
        const res = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-api-key": apiKey,
            "anthropic-version": "2023-06-01",
            "anthropic-dangerous-direct-browser-access": "true",
          },
          body: JSON.stringify({
            model: "claude-sonnet-4-20250514",
            max_tokens: 20,
            messages: [{ role: "user", content: prompt }],
          }),
        });
        const data = await res.json();
        response = data.content?.[0]?.text?.trim() || "";
      }

      // 3. 응답 파싱 (카테고리 ID 추출)
      const clean = response.replace(/['"]/g, "").trim();
      const matched = categories.find(
        (c) =>
          c.id.toLowerCase() === clean.toLowerCase() ||
          c.label.includes(clean) ||
          clean.includes(c.id) ||
          clean.includes(c.label)
      );

      if (matched) {
        setRecommendedCategory(matched.id);
        onCategoryChange(matched.id);
      } else {
        // 기본값: etc
        setRecommendedCategory("etc");
        onCategoryChange("etc");
      }
    } catch (err) {
      setRecommendError(
        `카테고리 추천 실패: ${err instanceof Error ? err.message : "알 수 없는 오류"}`
      );
    } finally {
      setIsRecommending(false);
    }
  }, [aiMarkdown, provider, apiKey, categories, onCategoryChange]);

  // 마크다운 미리보기 (첫 300자)
  const preview = aiMarkdown.slice(0, 300) + (aiMarkdown.length > 300 ? "..." : "");

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div className={styles.modal}>
        {/* 헤더 */}
        <div className={styles.header}>
          <h2 id="modal-title" className={styles.title}>
            💾 AI 마크다운 저장
          </h2>
          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            aria-label="닫기"
          >
            ✕
          </button>
        </div>

        {/* 미리보기 */}
        <div className={styles.preview}>
          <p className={styles.previewLabel}>미리보기</p>
          <div className={styles.previewContent}>
            <pre className={styles.previewText}>{preview}</pre>
          </div>
          {originalFileName && (
            <p className={styles.sourceFile}>원본: {originalFileName}</p>
          )}
        </div>

        {/* 카테고리 선택 */}
        <div className={styles.categorySection}>
          <div className={styles.categoryHeader}>
            <p className={styles.categoryLabel}>카테고리</p>
            <button
              type="button"
              className={styles.recommendBtn}
              onClick={handleRecommend}
              disabled={isRecommending || !apiKey}
            >
              {isRecommending ? "🤖 추천 중..." : "✨ AI 추천"}
            </button>
          </div>
          {recommendError && (
            <p className={styles.recommendError}>{recommendError}</p>
          )}

          <div className={styles.categoryGrid}>
            {categories.map((cat) => {
              const isSelected = recommendedCategory === cat.id;
              const isRecommended = category === cat.id && !isRecommending;
              return (
                <button
                  key={cat.id}
                  type="button"
                  className={[
                    styles.categoryChip,
                    isSelected && styles.categoryChipSelected,
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  onClick={() => {
                    setRecommendedCategory(cat.id);
                    onCategoryChange(cat.id);
                  }}
                >
                  <span className={styles.categoryIcon}>
                    {CATEGORY_ICONS[cat.id] || "📄"}
                  </span>
                  <span className={styles.categoryName}>{cat.label}</span>
                  {isRecommended && (
                    <span className={styles.recommendedBadge}>추천</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* 액션 버튼 */}
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.discardBtn}
            onClick={onDiscard}
          >
            🗑️ 삭제
          </button>
          <div className={styles.primaryActions}>
            <button
              type="button"
              className={styles.cancelBtn}
              onClick={onClose}
            >
              취소
            </button>
            <button
              type="button"
              className={styles.saveBtn}
              onClick={onSave}
            >
              💾 저장
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
