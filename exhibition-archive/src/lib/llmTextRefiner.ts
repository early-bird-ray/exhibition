/**
 * LLM Text Refiner
 * Takes raw OCR-extracted text and uses LLM to clean up and restructure as Markdown.
 * [변경 2026-04-05] SYSTEM_PROMPT 전시 자료 특화 + Vision API 제거 (Tesseract OCR → refineText 파이프라인)
 */

export type LlmProvider = "gpt" | "gemini" | "claude";

export interface RefineOptions {
  provider: LlmProvider;
  apiKey: string;
  model: string;
  rawText: string;
  fileName: string;
}

export interface RefineResult {
  markdown: string;
  success: boolean;
  error?: string;
}

const SYSTEM_PROMPT = `You are a precision document organizer for Korean exhibition and trade show materials.

You receive raw OCR text extracted from:
- Business cards (名刺): Korean/English company cards from exhibition booths
- Brochures: Product/service promotional materials
- PDF pages: Catalogs, spec sheets, technical documents
- Memos: Handwritten or printed notes from exhibitions

Your task:
1. Clean up OCR noise (remove garbled characters, fix common misrecognitions)
2. Preserve ALL meaningful information - do not omit any data
3. Identify document type and apply appropriate structure:

**For BUSINESS CARDS:**
- Organization: Name / Title / Department / Company / Phone / Email / Website / Address
- Use a clean contact table format
- Extract booth number if present
- Note any product/service keywords

**For BROCHURES/PDFs:**
- Create clear heading hierarchy (## for sections, ### for subsections)
- Use bullet lists for product features/specs
- Format tables properly with | columns |
- Extract company name, event name, booth number if present
- Highlight contact information in blockquotes

**For MEMOS/NOTES:**
- Preserve the original structure
- Add relevant heading if content suggests one
- Note any dates, event names, or contact information

**Formatting rules:**
- Use # ## ### for heading hierarchy
- Render tables as | column | alignment |
- Use - for bullet lists, 1. for numbered lists
- Use **bold** for company names, product names, key terms
- Use > for contact blocks, callout boxes, mission statements
- Separate distinct sections with --- horizontal rules
- Preserve ALL Korean text exactly as written
- Keep both Korean and English for mixed-language documents

**CRITICAL:**
- Do NOT omit any phone numbers, email addresses, booth numbers, or URLs
- Do NOT summarize or paraphrase - output the structured information verbatim where possible
- Do NOT add any preamble, explanation, or meta-commentary
- Output ONLY the cleaned and structured Markdown
- If OCR quality is poor, still output what you can read and mark unclear parts with (?)

Output ONLY the cleaned and structured Markdown content.
`;

function buildUserPrompt(fileName: string, rawText: string): string {
  return (
    "File: " +
    fileName +
    "\n\n" +
    "Raw OCR text:\n" +
    "```\n" +
    rawText +
    "\n```\n\n" +
    "Please clean up and restructure this OCR text into well-formatted Markdown."
  );
}

/** OpenAI / GPT */
async function refineWithGpt(options: RefineOptions): Promise<RefineResult> {
  const url = "https://api.openai.com/v1/chat/completions";
  const body = {
    model: options.model || "gpt-4o-mini",
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: buildUserPrompt(options.fileName, options.rawText) },
    ],
    temperature: 0.2,
    max_tokens: 4096,
  };

  if (window.eaArchive?.llmRequest) {
    const res = await window.eaArchive.llmRequest({
      url,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + options.apiKey,
      },
      body,
    });
    if (!res.ok) {
      return { markdown: "", success: false, error: "GPT API error (" + res.status + "): " + (res.data?.error?.message || JSON.stringify(res.data)) };
    }
    return { markdown: res.data.choices?.[0]?.message?.content?.trim() || "", success: true };
  }

  // Fallback (might fail CORS in browser)
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + options.apiKey,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res.text();
    return { markdown: "", success: false, error: "GPT API error (" + res.status + "): " + err };
  }

  const data = await res.json();
  const content = data.choices?.[0]?.message?.content || "";
  return { markdown: content.trim(), success: true };
}

/** Google Gemini */
async function refineWithGemini(options: RefineOptions): Promise<RefineResult> {
  const shortModel = options.model || "gemini-2.0-flash";
  const modelName = shortModel.startsWith("models/") ? shortModel : "models/" + shortModel;
  const url =
    "https://generativelanguage.googleapis.com/v1beta/" +
    modelName +
    ":generateContent?key=" +
    options.apiKey;

  const body = {
    contents: [{ parts: [{ text: buildUserPrompt(options.fileName, options.rawText) }] }],
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    generationConfig: { temperature: 0.2, maxOutputTokens: 4096 },
  };

  if (window.eaArchive?.llmRequest) {
    const res = await window.eaArchive.llmRequest({
      url,
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });
    if (!res.ok) {
      const errText = res.error || JSON.stringify(res.data);
      let errorMsg = "Gemini API error (" + res.status + "): " + errText;
      if (res.status === 400 && options.apiKey.startsWith("sk-")) {
        errorMsg = "API 키 오류 (400): 현재 Gemini가 선택되어 있으나, 입력된 키는 OpenAI/Claude용인 것 같습니다.";
      }
      return { markdown: "", success: false, error: errorMsg };
    }
    const content = res.data.candidates?.[0]?.content?.parts?.[0]?.text || "";
    return { markdown: content.trim(), success: true };
  }

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text();
    let errorMsg = "Gemini API error (" + res.status + "): " + errText;
    if (res.status === 400 && options.apiKey.startsWith("sk-")) {
      errorMsg = "API 키 오류 (400): 현재 Gemini가 선택되어 있으나, 입력된 키는 OpenAI/Claude용인 것 같습니다.";
    }
    return { markdown: "", success: false, error: errorMsg };
  }

  const data = await res.json();
  const content = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
  return { markdown: content.trim(), success: true };
}

/** Anthropic Claude (via electron IPC, vite dev proxy, or direct) */
async function refineWithClaude(options: RefineOptions): Promise<RefineResult> {
  const directUrl = "https://api.anthropic.com/v1/messages";
  // 브라우저에서는 vite dev proxy 경유 (CORS 회피)
  const browserUrl = "/api/anthropic/v1/messages";
  const body = {
    model: options.model || "claude-3-5-haiku-20241022",
    max_tokens: 4096,
    system: SYSTEM_PROMPT,
    messages: [
      { role: "user", content: buildUserPrompt(options.fileName, options.rawText) },
    ],
  };

  if (window.eaArchive?.llmRequest) {
    const res = await window.eaArchive.llmRequest({
      url: directUrl,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": options.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body,
    });
    if (!res.ok) {
      return { markdown: "", success: false, error: "Claude API error (" + res.status + "): " + (res.data?.error?.message || JSON.stringify(res.data)) };
    }
    return { markdown: res.data.content?.[0]?.text?.trim() || "", success: true };
  }

  const res = await fetch(browserUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": options.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res.text();
    return { markdown: "", success: false, error: "Claude API error (" + res.status + "): " + err };
  }

  const data = await res.json();
  const content = data.content?.[0]?.text || "";
  return { markdown: content.trim(), success: true };
}

/**
 * Refine raw OCR text using the configured LLM provider.
 */
export async function refineText(options: RefineOptions): Promise<RefineResult> {
  if (!options.apiKey) {
    return {
      markdown: "",
      success: false,
      error: "API key is not configured. Please set it in Settings.",
    };
  }
  if (!options.rawText.trim()) {
    return { markdown: "", success: false, error: "No text to refine." };
  }

  switch (options.provider) {
    case "gpt":
      return refineWithGpt(options);
    case "gemini":
      return refineWithGemini(options);
    case "claude":
      return refineWithClaude(options);
    default:
      return { markdown: "", success: false, error: "Unknown provider: " + options.provider };
  }
}
