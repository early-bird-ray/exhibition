/**
 * Saved Markdown DB — AI 마크다운 영구 저장 + 히스토리 추적
 *
 * [신규 2026-04-05]
 * - AI 마크다운 완성 시 폴더에 .md 파일로 저장
 * - 삭제 불가 (히스토리만 누적)
 * - 카테고리별 폴더 자동 구성
 * - LLM 카테고리 추천 + 사용자 수정 지원
 *
 * 저장소 구조:
 *   {projectFolder}/saved-markdowns/
 *     {category}/
 *       {date}-{seq}.md
 *     saved-md-index.json   ← 카탈로그 (삭제 불가)
 */

const fs = require("node:fs");
const path = require("node:path");

// ── 카테고리 정의 ────────────────────────────────────────────
const CATEGORIES = [
  "AI_IT",
  "semiconductor",
  "automotive",
  "display",
  "healthcare",
  "manufacturing",
  "energy",
  "robotics",
  "network",
  "etc",
];

const CATEGORY_LABELS = {
  AI_IT: "AI/IT",
  semiconductor: "반도체",
  automotive: "자동차",
  display: "디스플레이",
  healthcare: "의료/건강",
  manufacturing: "제조/스마트팩토리",
  energy: "에너지",
  robotics: "로봇/자율주행",
  network: "네트워크/通信",
  etc: "기타",
};

// ── 경로 헬퍼 ───────────────────────────────────────────────
function getBaseFolder(projectFolder) {
  return path.join(projectFolder, "saved-markdowns");
}

function getIndexPath(projectFolder) {
  return path.join(getBaseFolder(projectFolder), "saved-md-index.json");
}

function getCategoryFolder(projectFolder, category) {
  return path.join(getBaseFolder(projectFolder), category);
}

// ── 인덱스 로드/저장 ────────────────────────────────────────
function loadIndex(projectFolder) {
  const indexPath = getIndexPath(projectFolder);
  if (!fs.existsSync(indexPath)) {
    return {
      version: 1,
      createdAt: new Date().toISOString(),
      entries: [],
    };
  }
  try {
    return JSON.parse(fs.readFileSync(indexPath, "utf-8"));
  } catch {
    return { version: 1, createdAt: new Date().toISOString(), entries: [] };
  }
}

function saveIndex(projectFolder, index) {
  const indexPath = getIndexPath(projectFolder);
  // 카탈로그는 절대 삭제하지 않음
  index.updatedAt = new Date().toISOString();
  fs.writeFileSync(indexPath, JSON.stringify(index, null, 2), "utf-8");
}

// ── 폴더 초기화 ─────────────────────────────────────────────
function ensureFolders(projectFolder) {
  if (!projectFolder || typeof projectFolder !== 'string') {
    throw new Error("ensureFolders: projectFolder가 유효하지 않습니다: " + JSON.stringify(projectFolder));
  }
  const base = getBaseFolder(projectFolder);
  if (!fs.existsSync(base)) {
    fs.mkdirSync(base, { recursive: true });
  }
  for (const cat of CATEGORIES) {
    const catDir = getCategoryFolder(projectFolder, cat);
    if (!fs.existsSync(catDir)) {
      fs.mkdirSync(catDir, { recursive: true });
    }
  }
}

// ── 시퀀스 번호 생성 ────────────────────────────────────────
function nextSeq(projectFolder, dateStr) {
  if (!projectFolder) throw new Error("nextSeq: projectFolder 없음");
  const index = loadIndex(projectFolder);
  let maxSeq = 0;
  for (const e of index.entries) {
    if (e.fileName && e.fileName.startsWith(dateStr)) {
      const seq = parseInt(e.fileName.match(/-(\d+)\.md$/)?.[1] || "0", 10);
      if (seq > maxSeq) maxSeq = seq;
    }
  }
  return maxSeq + 1;
}

// ── 메인: 마크다운 저장 ─────────────────────────────────────
/**
 * AI 마크다운을 저장합니다.
 *
 * @param {Object} opts
 * @param {string} opts.projectFolder     — 프로젝트 루트
 * @param {string} opts.aiMarkdown        — 생성된 마크다운 내용
 * @param {string} opts.recommendedCategory — LLM 추천 카테고리
 * @param {string} opts.originalMaterialId — 원본 자료 ID
 * @param {Object} opts.metadata          — 추가 메타데이터
 * @returns {Object} 저장 결과
 */
function saveMarkdown({ projectFolder, aiMarkdown, recommendedCategory, originalMaterialId, metadata = {} }) {
  // [debug 2026-04-05] projectFolder 유효성 사전 체크
  if (!projectFolder || typeof projectFolder !== 'string') {
    console.error("[savedMdDb] FATAL: projectFolder가 유효하지 않습니다:", projectFolder, typeof projectFolder);
    return { success: false, error: "projectFolder가 유효하지 않습니다: " + JSON.stringify(projectFolder) };
  }
  if (!aiMarkdown || typeof aiMarkdown !== 'string') {
    console.error("[savedMdDb] FATAL: aiMarkdown이 유효하지 않습니다:", aiMarkdown);
    return { success: false, error: "aiMarkdown이 유효하지 않습니다" };
  }
  try {
    console.log("[savedMdDb.saveMarkdown] projectFolder:", projectFolder);
    ensureFolders(projectFolder);

    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10).replace(/-/g, ""); // "20260405"
    const seq = nextSeq(projectFolder, dateStr);
    const entryId = `${dateStr}-${String(seq).padStart(3, "0")}`;
    const category = CATEGORIES.includes(recommendedCategory) ? recommendedCategory : "etc";
    const fileName = `${entryId}.md`;
    const categoryDir = getCategoryFolder(projectFolder, category);
    const filePath = path.join(categoryDir, fileName);
    const relativePath = path.join("saved-markdowns", category, fileName);

    // .md 파일 작성
    const content = buildMarkdownFile({ entryId, aiMarkdown, category, metadata, savedAt: now });
    fs.writeFileSync(filePath, content, "utf-8");

    // 카탈로그에 기록 (히스토리)
    const index = loadIndex(projectFolder);
    const entry = {
      id: entryId,
      category,
      recommendedCategory,
      categoryAccepted: true,
      originalMaterialId: originalMaterialId || null,
      fileName,
      relativePath: relativePath.replace(/\\/g, "/"),
      filePath: filePath.replace(/\\/g, "/"),
      createdAt: now.toISOString(),
      history: [
        {
          action: "created",
          category,
          recommendedCategory,
          timestamp: now.toISOString(),
        },
      ],
    };
    index.entries.push(entry);
    saveIndex(projectFolder, index);

    return {
      success: true,
      entryId,
      filePath: filePath.replace(/\\/g, "/"),
      relativePath,
      category,
    };
  } catch (err) {
    console.error("[savedMdDb.saveMarkdown] ERROR:", err.message, err.stack);
    return { success: false, error: err.message };
  }
}

// ── 카테고리 변경 ───────────────────────────────────────────
/**
 * 저장된 마크다운의 카테고리를 변경합니다.
 */
function changeCategory(projectFolder, entryId, newCategory) {
  const index = loadIndex(projectFolder);
  const entry = index.entries.find((e) => e.id === entryId);
  if (!entry) {
    return { success: false, error: "Entry not found" };
  }

  const oldCategory = entry.category;
  if (oldCategory === newCategory) {
    return { success: true, entry };
  }

  // 파일 이동
  const oldFilePath = entry.filePath;
  const newCategoryDir = getCategoryFolder(projectFolder, newCategory);
  const newFileName = entry.fileName; // 파일명은 유지
  const newFilePath = path.join(newCategoryDir, newFileName);

  if (fs.existsSync(oldFilePath)) {
    fs.renameSync(oldFilePath, newFilePath);
  }

  // 인덱스 업데이트
  entry.category = newCategory;
  entry.relativePath = path.join("saved-markdowns", newCategory, newFileName).replace(/\\/g, "/");
  entry.filePath = newFilePath.replace(/\\/g, "/");
  entry.history.push({
    action: "category_changed",
    from: oldCategory,
    to: newCategory,
    timestamp: new Date().toISOString(),
  });

  saveIndex(projectFolder, index);
  return { success: true, entry };
}

// ── 카테고리 재추천 (LLM용 프롬프트 생성) ─────────────────
/**
 * LLM에 카테고리를 추천받기 위한 프롬프트를 생성합니다.
 */
function buildCategoryRecommendPrompt(markdownContent, existingCategories) {
  const categoryList = CATEGORIES.map((c) => {
    const label = CATEGORY_LABELS[c] || c;
    return `  - ${c}: ${label}`;
  }).join("\n");

  return `다음 전시 자료 마크다운의 내용을 분석하여 가장 적절한 카테고리를 하나 선택하세요.

카테고리 목록:
${categoryList}

마크다운 내용:
---
${markdownContent.slice(0, 2000)}
---

카테고리만回答してください (예: "AI_IT" 또는 "semiconductor").`;
}

// ── 파일 내용 빌드 ─────────────────────────────────────────
function buildMarkdownFile({ entryId, aiMarkdown, category, metadata, savedAt }) {
  const frontmatter = [
    "---",
    `id: ${entryId}`,
    `category: ${category}`,
    `category_label: ${CATEGORY_LABELS[category] || category}`,
    `saved_at: ${savedAt.toISOString()}`,
    metadata.originalMaterialId ? `source_material: ${metadata.originalMaterialId}` : null,
    metadata.fileName ? `source_file: ${metadata.fileName}` : null,
    metadata.tags ? `tags: [${metadata.tags.map((t) => `"${t}"`).join(", ")}]` : null,
    "---",
    "",
  ].filter(Boolean).join("\n");

  return frontmatter + aiMarkdown;
}

// ── 전체 저장 목록 조회 ─────────────────────────────────────
function getAllSavedMarkdowns(projectFolder) {
  const index = loadIndex(projectFolder);
  return index.entries;
}

// ── 단일 조회 ───────────────────────────────────────────────
function getSavedMarkdown(projectFolder, entryId) {
  const index = loadIndex(projectFolder);
  return index.entries.find((e) => e.id === entryId) || null;
}

// ── 카테고리별 통계 ─────────────────────────────────────────
function getSavedStats(projectFolder) {
  const index = loadIndex(projectFolder);
  const byCategory = {};
  for (const cat of CATEGORIES) {
    byCategory[cat] = 0;
  }
  for (const e of index.entries) {
    if (byCategory[e.category] !== undefined) {
      byCategory[e.category]++;
    } else {
      byCategory.etc = (byCategory.etc || 0) + 1;
    }
  }
  return {
    total: index.entries.length,
    byCategory,
    lastSaved: index.entries.length > 0 ? index.entries[index.entries.length - 1].createdAt : null,
  };
}

// ── 내보내기 ────────────────────────────────────────────────
function exportToFolder(projectFolder, targetFolder) {
  const index = loadIndex(projectFolder);
  let count = 0;
  for (const entry of index.entries) {
    const src = entry.filePath;
    if (fs.existsSync(src)) {
      const dest = path.join(targetFolder, entry.category, entry.fileName);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(src, dest);
      count++;
    }
  }
  return count;
}

module.exports = {
  CATEGORIES,
  CATEGORY_LABELS,
  ensureFolders,
  saveMarkdown,
  changeCategory,
  buildCategoryRecommendPrompt,
  getAllSavedMarkdowns,
  getSavedMarkdown,
  getSavedStats,
  exportToFolder,
};
