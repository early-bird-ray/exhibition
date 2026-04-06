/**
 * LLM Vision Extractor
 * 이미지를 Vision API에 직접 보내 구조화된 마크다운을 추출한다.
 * Tesseract OCR 대신 또는 보완용으로 사용.
 */

export type LlmProvider = "gpt" | "gemini" | "claude";

export interface VisionExtractOptions {
  provider: LlmProvider;
  apiKey: string;
  model: string;
  imageBase64: string;
  mimeType: string;
  fileName: string;
}

export interface VisionExtractResult {
  markdown: string;
  success: boolean;
  error?: string;
}

const VISION_SYSTEM_PROMPT = `You are a precision document OCR and structuring system. You receive a scanned document image (business cards, brochures, pamphlets, PDF pages, memos from Korean exhibitions/trade shows).

Your task:
1. Extract ALL visible text from the image with 100% accuracy.
2. Identify the document's visual structure — headings, sub-headings, sections, columns, tables, lists, contact blocks, charts, diagrams with labels.
3. Output the content as well-structured, readable Markdown that faithfully represents the original document's layout and hierarchy.

Formatting rules:
- Use # ## ### for heading hierarchy based on visual prominence (size, boldness).
- Render tabular data as proper Markdown tables with | column | alignment |.
- Render lists as - bulleted or 1. numbered lists.
- Use **bold** for visually bold text, *italic* for emphasized text.
- Use > blockquote for callout boxes, highlighted quotes, or mission statements.
- Separate distinct sections with --- horizontal rules.
- For multi-column layouts: process left column first, then right column, clearly separated with ## headings.
- For organization charts: represent as hierarchical lists or tables.
- For diagrams/charts with text labels: extract all labels and describe structure as a table.
- Preserve ALL Korean text exactly as written. For mixed Korean-English, keep both.
- Do NOT add any commentary, description of the image, or explanations.
- Output ONLY the extracted and structured Markdown content.
- If numbers, percentages, dates, or contact info are visible, extract them precisely.`;

function buildVisionUserPrompt(fileName: string): string {
  return `이 문서 이미지의 모든 텍스트를 추출하고, 원본의 레이아웃과 구조를 최대한 반영하여 정돈된 마크다운으로 출력해 주세요.\n\n파일명: ${fileName}`;
}

/** OpenAI GPT-4o Vision */
async function extractWithGpt(options: VisionExtractOptions): Promise<VisionExtractResult> {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${options.apiKey}`,
    },
    body: JSON.stringify({
      model: options.model || "gpt-4o",
      messages: [
        { role: "system", content: VISION_SYSTEM_PROMPT },
        {
          role: "user",
          content: [
            { type: "text", text: buildVisionUserPrompt(options.fileName) },
            {
              type: "image_url",
              image_url: {
                url: `data:${options.mimeType};base64,${options.imageBase64}`,
                detail: "high",
              },
            },
          ],
        },
      ],
      temperature: 0.1,
      max_tokens: 4096,
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    return { markdown: "", success: false, error: `GPT Vision 오류 (${res.status}): ${err}` };
  }

  const data = await res.json();
  const content = data.choices?.[0]?.message?.content || "";
  return { markdown: content.trim(), success: true };
}

/** Google Gemini Vision */
async function extractWithGemini(options: VisionExtractOptions): Promise<VisionExtractResult> {
  const model = options.model || "gemini-2.0-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${options.apiKey}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: VISION_SYSTEM_PROMPT }] },
      contents: [
        {
          parts: [
            { text: buildVisionUserPrompt(options.fileName) },
            {
              inlineData: {
                mimeType: options.mimeType,
                data: options.imageBase64,
              },
            },
          ],
        },
      ],
      generationConfig: { temperature: 0.1, maxOutputTokens: 8192 },
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    return { markdown: "", success: false, error: `Gemini Vision 오류 (${res.status}): ${err}` };
  }

  const data = await res.json();
  const content = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
  return { markdown: content.trim(), success: true };
}

/** Anthropic Claude Vision */
async function extractWithClaude(options: VisionExtractOptions): Promise<VisionExtractResult> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": options.apiKey,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify({
      model: options.model || "claude-sonnet-4-20250514",
      max_tokens: 4096,
      system: VISION_SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: {
                type: "base64",
                media_type: options.mimeType,
                data: options.imageBase64,
              },
            },
            {
              type: "text",
              text: buildVisionUserPrompt(options.fileName),
            },
          ],
        },
      ],
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    return { markdown: "", success: false, error: `Claude Vision 오류 (${res.status}): ${err}` };
  }

  const data = await res.json();
  const content = data.content?.[0]?.text || "";
  return { markdown: content.trim(), success: true };
}

/**
 * Vision API로 이미지에서 구조화된 마크다운을 추출한다.
 */
export async function extractVision(options: VisionExtractOptions): Promise<VisionExtractResult> {
  if (!options.apiKey) {
    return { markdown: "", success: false, error: "API Key가 설정되지 않았습니다. 설정에서 입력해 주세요." };
  }
  if (!options.imageBase64) {
    return { markdown: "", success: false, error: "이미지 데이터가 없습니다." };
  }

  try {
    switch (options.provider) {
      case "gpt":
        return await extractWithGpt(options);
      case "gemini":
        return await extractWithGemini(options);
      case "claude":
        return await extractWithClaude(options);
      default:
        return { markdown: "", success: false, error: `알 수 없는 공급자: ${options.provider}` };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { markdown: "", success: false, error: `네트워크 오류: ${msg}` };
  }
}
