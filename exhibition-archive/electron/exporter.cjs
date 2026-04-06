/**
 * Exporter — 인덱싱된 자료를 Markdown 파일로 일괄 내보내기
 *
 * [신규 2026-04-05]
 * - 전체/선택 자료 → Markdown 파일 내보내기
 * - 원본 파일 복사 또는 링크 가능
 * - 내보내기 로그 기록
 */

const fs = require("node:fs");
const path = require("node:path");

/**
 * 마크다운 텍스트에서 파일명으로 사용할 수 없는 문자 제거
 */
function sanitizeFileName(name) {
  return name
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
    .replace(/\s+/g, "_")
    .slice(0, 100);
}

/**
 * MaterialRecord를 Markdown 문서로 변환
 */
function materialToMarkdown(material, options = {}) {
  const {
    includeOcrText = true,
    includeMetadata = true,
    includeAiMarkdown = false,
    aiMarkdownContent = "",
  } = options;

  const lines = [];

  // Title
  lines.push(`# ${material.fileName}`);
  lines.push("");

  // Metadata table
  if (includeMetadata) {
    lines.push("## Metadata");
    lines.push("");
    lines.push("| Field | Value |");
    lines.push("|-------|-------|");
    lines.push(`| File Name | ${material.fileName} |`);
    lines.push(`| File Path | \`${material.relativePath || material.filePath}\` |`);
    lines.push(`| Material Type | ${material.materialType} |`);
    lines.push(`| Category | ${material.category || "-"} |`);
    lines.push(`| File Size | ${formatFileSize(material.fileSize)} |`);
    lines.push(`| OCR Done | ${material.ocrDone ? "Yes" : "No"} |`);
    lines.push(`| Created | ${(material.createdAt || "").slice(0, 16).replace("T", " ")} |`);
    lines.push(`| Modified | ${(material.fileModified || "").slice(0, 16).replace("T", " ")} |`);

    // [신규 2026-04-05] Entity fields
    if (material.eventNames?.length) {
      lines.push(`| Events | ${material.eventNames.join(", ")} |`);
    }
    if (material.companyNames?.length) {
      lines.push(`| Companies | ${material.companyNames.join(", ")} |`);
    }
    if (material.boothNumbers?.length) {
      lines.push(`| Booth Numbers | ${material.boothNumbers.join(", ")} |`);
    }
    if (material.emails?.length) {
      lines.push(`| Emails | ${material.emails.join(", ")} |`);
    }
    if (material.phoneNumbers?.length) {
      lines.push(`| Phone Numbers | ${material.phoneNumbers.join(", ")} |`);
    }
    if (material.personNames?.length) {
      lines.push(`| Persons | ${material.personNames.join(", ")} |`);
    }
    if (material.language) {
      lines.push(`| Language | ${material.language} |`);
    }
    if (material.qualityScore !== undefined) {
      lines.push(`| OCR Quality | ${material.qualityScore}/100 |`);
    }

    lines.push("");
  }

  // Tags
  if (material.tags?.length) {
    lines.push("## Tags");
    lines.push("");
    lines.push(material.tags.map((t) => `\`${t}\``).join("  "));
    lines.push("");
  }

  // AI-generated Markdown (if provided)
  if (includeAiMarkdown && aiMarkdownContent) {
    lines.push("## AI-Generated Markdown");
    lines.push("");
    lines.push(aiMarkdownContent);
    lines.push("");
  }

  // OCR extracted text
  if (includeOcrText && material.extractedText) {
    lines.push("## Extracted Text (OCR)");
    lines.push("");
    lines.push("```");
    lines.push(material.extractedText);
    lines.push("```");
    lines.push("");
  }

  // Footer
  lines.push("---");
  lines.push(`> Exported from Exhibition Archive on ${new Date().toISOString().slice(0, 10)}`);

  return lines.join("\n");
}

function formatFileSize(bytes) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

/**
 * 전체 자료를 지정된 폴더로 내보내기
 * @param {Array} materials - 자료 배열
 * @param {string} exportFolder - 내보내기 대상 폴더
 * @param {Object} options - 옵션
 * @returns {{ success: number, failed: number, errors: string[] }}
 */
function exportAll(materials, exportFolder, options = {}) {
  const {
    subfolderByType = true,
    subfolderByEvent = false,
    copyOriginal = false,
    originalFolder = "",
    includeAiMarkdown = false,
    aiMarkdownMap = {},
    onProgress = null,
  } = options;

  // 내보내기 폴더 생성
  if (!fs.existsSync(exportFolder)) {
    fs.mkdirSync(exportFolder, { recursive: true });
  }

  let success = 0;
  let failed = 0;
  const errors = [];

  for (let i = 0; i < materials.length; i++) {
    const m = materials[i];
    try {
      // 서브폴더 결정
      let targetDir = exportFolder;
      if (subfolderByType && m.materialType) {
        targetDir = path.join(exportFolder, m.materialType);
      }
      if (subfolderByEvent && m.eventNames?.length) {
        const eventName = sanitizeFileName(m.eventNames[0]);
        targetDir = path.join(targetDir, eventName);
      }

      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }

      // Markdown 파일명 생성
      const baseName = sanitizeFileName(m.fileName.replace(/\.[^.]+$/, ""));
      const mdFileName = `${baseName}.md`;
      let mdFilePath = path.join(targetDir, mdFileName);

      // 중복文件名 처리
      let counter = 1;
      while (fs.existsSync(mdFilePath)) {
        mdFileName = `${baseName}_${counter}.md`;
        mdFilePath = path.join(targetDir, mdFileName);
        counter++;
      }

      // Markdown 생성
      const aiMd = includeAiMarkdown ? (aiMarkdownMap[m.id] || "") : "";
      const content = materialToMarkdown(m, {
        includeOcrText: true,
        includeMetadata: true,
        includeAiMarkdown,
        aiMarkdownContent: aiMd,
      });

      fs.writeFileSync(mdFilePath, content, "utf-8");

      // 원본 파일 복사 (선택)
      if (copyOriginal && originalFolder) {
        const originalPath = path.join(originalFolder, m.relativePath || m.filePath);
        if (fs.existsSync(originalPath)) {
          const ext = path.extname(m.fileName).toLowerCase();
          const originalDest = path.join(targetDir, sanitizeFileName(m.fileName));
          fs.copyFileSync(originalPath, originalDest);
        }
      }

      success++;
      if (onProgress) {
        onProgress({ current: i + 1, total: materials.length, fileName: m.fileName });
      }
    } catch (err) {
      failed++;
      errors.push(`${m.fileName}: ${err.message}`);
    }
  }

  return { success, failed, errors };
}

/**
 * 단일 자료를 Markdown 문자열로 변환 (메모리 내)
 */
function exportToString(material, options = {}) {
  return materialToMarkdown(material, options);
}

module.exports = { exportAll, exportToString, materialToMarkdown };
