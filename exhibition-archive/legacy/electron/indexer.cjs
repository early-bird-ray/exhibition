/**
 * 파일 스캐너 + 텍스트 추출기
 * - 이미지: Tesseract.js OCR
 * - PDF: pdfjs-dist 텍스트 추출
 *
 * [변경 2026-04-05]
 * - entityExtractor.cjs: eventName, companyName, boothNumber 등 자동 추출
 * - autoTagger.cjs: extractedText 기반 자동 태그 생성
 */

const fs = require("node:fs");
const path = require("node:path");
const { extractEntities } = require("./entityExtractor.cjs");
const { generateAutoTags, calculateQualityScore } = require("./autoTagger.cjs");

const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".bmp", ".tiff", ".tif", ".webp"]);
const PDF_EXTS = new Set([".pdf"]);
const ALL_EXTS = new Set([...IMAGE_EXTS, ...PDF_EXTS]);

/** projectFolder 밖의 파일만 복사 (startsWith 오판 방지) */
function isFileInsideProject(filePath, projectFolder) {
  const rel = path.relative(projectFolder, filePath);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

/** 카테고리 자동 판별 (폴더 이름 기반) */
function detectCategory(filePath, projectFolder) {
  const rel = path.relative(projectFolder, filePath).replace(/\\/g, "/");
  const firstDir = rel.split("/")[0] || "";
  const map = {
    "명함": "business_card",
    "브로슈어": "brochure",
    "PDF": "pdf",
    "메모": "memo",
    "기타": "etc",
  };
  return map[firstDir] || "etc";
}

/** materialType 판별 */
function detectMaterialType(filePath, category) {
  const ext = path.extname(filePath).toLowerCase();
  if (PDF_EXTS.has(ext)) return "pdf";
  if (category !== "etc") return category;
  return "etc";
}

/** 폴더 재귀 스캔 — 지원되는 파일 목록 반환 */
function scanFolder(folderPath) {
  const results = [];

  function walk(dir) {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (ALL_EXTS.has(ext)) {
          results.push(fullPath);
        }
      }
    }
  }

  walk(folderPath);
  return results;
}

/** 이미지 PDF 폴백: 페이지를 PNG로 렌더링한 뒤 Tesseract OCR 적용 */
async function ocrPdfPages(filePath) {
  try {
    const { pdfToPng } = require("pdf-to-png-converter");
    const Tesseract = require("tesseract.js");

    const pngPages = await pdfToPng(filePath, {
      viewportScale: 2.0,
      disableFontFace: true,
      useSystemFonts: true,
    });

    const limit = Math.min(pngPages.length, 30);
    const results = [];
    for (let i = 0; i < limit; i++) {
      try {
        const { data: { text } } = await Tesseract.recognize(pngPages[i].content, "kor+eng", {
          logger: () => {},
        });
        const trimmed = text.trim();
        if (trimmed) results.push(`# Page ${i + 1}\n\n${trimmed}`);
      } catch (pageErr) {
        console.warn(`[indexer] PDF OCR 페이지 ${i + 1} 실패:`, pageErr.message);
      }
    }
    return results.join("\n\n");
  } catch (err) {
    console.error(`[indexer] PDF OCR 폴백 실패: ${filePath}`, err.message);
    return "";
  }
}

/** PDF 텍스트 추출 */
async function extractPdfText(filePath) {
  try {
    const pdfjsLib = require("pdfjs-dist/legacy/build/pdf.js");
    const data = new Uint8Array(fs.readFileSync(filePath));
    const doc = await pdfjsLib.getDocument({ data, useSystemFonts: true }).promise;
    const pages = [];

    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      const text = content.items.map((item) => item.str).join(" ");
      if (text.trim()) pages.push(text.trim());
    }

    if (pages.length === 0) {
      console.info(`[indexer] 텍스트 레이어 없음 — OCR 폴백 시작: ${filePath}`);
      return await ocrPdfPages(filePath);
    }

    return pages.join("\n\n");
  } catch (err) {
    console.error(`[indexer] PDF 추출 실패: ${filePath}`, err.message);
    return "";
  }
}

/** 이미지 OCR 텍스트 추출 */
async function extractImageText(filePath) {
  try {
    const Tesseract = require("tesseract.js");
    const { data: { text } } = await Tesseract.recognize(filePath, "kor+eng", {
      logger: () => {},
    });
    return text.trim();
  } catch (err) {
    console.error(`[indexer] OCR 실패: ${filePath}`, err.message);
    return "";
  }
}

/** 파일 1건 인덱싱 */
async function indexFile(filePath, projectFolder) {
  const ext = path.extname(filePath).toLowerCase();
  const fileName = path.basename(filePath);
  const category = detectCategory(filePath, projectFolder);
  const materialType = detectMaterialType(filePath, category);
  
  let targetPath = filePath.replace(/\\/g, "/");

  // 로컬 관리: 프로젝트 밖 파일은 카테고리 하위로 복사 후 그 경로를 인덱스에 저장
  const isInside = isFileInsideProject(filePath, projectFolder);
  if (!isInside) {
    const targetDir = path.join(projectFolder, category);
    if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });
    
    // 파일명 중복 방지 (동일 파일명 존재 시 타임스탬프 추가)
    let destPath = path.join(targetDir, fileName);
    if (fs.existsSync(destPath)) {
      const nameOnly = path.parse(fileName).name;
      const extOnly = path.parse(fileName).ext;
      destPath = path.join(targetDir, `${nameOnly}_${Date.now()}${extOnly}`);
    }
    
    fs.copyFileSync(filePath, destPath);
    targetPath = destPath.replace(/\\/g, "/");
  }

  const relativePath = path.relative(projectFolder, targetPath).replace(/\\/g, "/");
  const stat = fs.statSync(targetPath);

  let extractedText = "";

  if (PDF_EXTS.has(ext)) {
    extractedText = await extractPdfText(targetPath);
  } else if (IMAGE_EXTS.has(ext)) {
    extractedText = await extractImageText(targetPath);
  }

  // [신규 2026-04-05] Entity 추출 + 자동 태그 생성
  const entities = extractEntities(extractedText);
  const autoTags = generateAutoTags(extractedText, entities);
  const qualityScore = calculateQualityScore(extractedText, entities);

  // 기존 수동 태그 + 신규 자동 태그 병합 (중복 제거)
  const baseTags = [materialType, category].filter((v) => v && v !== "etc");
  const allTags = [...new Set([...baseTags, ...autoTags])];

  return {
    filePath: targetPath,
    relativePath,
    fileName: path.basename(targetPath),
    category,
    materialType,
    extractedText,
    fileSize: stat.size,
    fileModified: stat.mtime.toISOString(),
    ocrDone: IMAGE_EXTS.has(ext) || (PDF_EXTS.has(ext) && !!extractedText),
    tags: allTags,

    // [신규 필드 2026-04-05]
    eventNames: entities.eventNames,
    companyNames: entities.companyNames,
    boothNumbers: entities.boothNumbers,
    emails: entities.emails,
    phoneNumbers: entities.phoneNumbers,
    personNames: entities.personNames,
    language: entities.language,
    qualityScore,
  };
}

module.exports = { scanFolder, indexFile, IMAGE_EXTS, PDF_EXTS, ALL_EXTS };
