/**
 * KMS 저장소 — JSON 기반 자료 인덱스 관리
 * 인덱싱된 자료의 메타데이터와 추출 텍스트를 저장/검색한다.
 */
const fs = require("node:fs");
const path = require("node:path");
const { app } = require("electron");

const DB_FILENAME = "kms-index.json";

/** LLM API 키는 연결 테스트 성공 시에만 저장 (공급자별) */
const API_KEY_PROVIDERS = ["gemini", "gpt", "claude"];

function getDbPath() {
  const userDataDir = app.getPath("userData");
  return path.join(userDataDir, DB_FILENAME);
}

function ensureApiKeys(db) {
  if (!db.apiKeys || typeof db.apiKeys !== "object") db.apiKeys = {};
  for (const p of API_KEY_PROVIDERS) {
    if (typeof db.apiKeys[p] !== "string") db.apiKeys[p] = "";
  }
  return db;
}

function load() {
  const dbPath = getDbPath();
  if (!fs.existsSync(dbPath)) {
    const empty = { materials: [], version: 1, updatedAt: new Date().toISOString() };
    return ensureApiKeys(empty);
  }
  try {
    const db = JSON.parse(fs.readFileSync(dbPath, "utf-8"));
    return ensureApiKeys(db);
  } catch {
    const empty = { materials: [], version: 1, updatedAt: new Date().toISOString() };
    return ensureApiKeys(empty);
  }
}

function save(db) {
  try {
    const dbPath = getDbPath();
    db.updatedAt = new Date().toISOString();
    fs.writeFileSync(dbPath, JSON.stringify(db, null, 2), "utf-8");
  } catch (err) {
    console.error("[db] KMS 저장 실패:", err.message);
  }
}

/** 자료 추가 (중복 경로 시 업데이트). aiMarkdown·id·createdAt은 인덱서 결과에 없으면 절대 삭제하지 않음 */
function upsertMaterial(material) {
  const db = load();
  const idx = db.materials.findIndex((m) => m.filePath === material.filePath);
  if (idx >= 0) {
    const prev = db.materials[idx];
    const next = { ...prev, ...material, updatedAt: new Date().toISOString() };
    if (!Object.prototype.hasOwnProperty.call(material, "aiMarkdown")) {
      next.aiMarkdown = prev.aiMarkdown;
    }
    if (!material.id) next.id = prev.id;
    if (!material.createdAt) next.createdAt = prev.createdAt;
    db.materials[idx] = next;
  } else {
    db.materials.push({
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      ...material,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  }
  save(db);
  return db;
}

/** 전체 자료 목록 */
function getAllMaterials() {
  return load().materials;
}

/** 키워드 검색 (FTS 대체 — extractedText, fileName, tags, entity 대상) */
function searchMaterials(query, filters) {
  if (!query || !query.trim()) {
    // 검색어 없이 필터만 있는 경우
    if (filters) return filterMaterials(filters);
    return [];
  }

  const db = load();
  const terms = query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  let results = db.materials
    .map((m) => {
      // [확장 2026-04-05] 검색 대상 확장: eventNames, companyNames, boothNumbers 등
      const haystack = [
        m.fileName || "",
        m.extractedText || "",
        (m.tags || []).join(" "),
        m.category || "",
        m.materialType || "",
        // 신규 entity 필드
        (m.eventNames || []).join(" "),
        (m.companyNames || []).join(" "),
        (m.boothNumbers || []).join(" "),
        (m.emails || []).join(" "),
        (m.phoneNumbers || []).join(" "),
        (m.personNames || []).join(" "),
      ]
        .join(" ")
        .toLowerCase();

      let score = 0;
      for (const t of terms) {
        if (haystack.includes(t)) score++;
      }

      // exact match boost
      for (const t of terms) {
        if ((m.fileName || "").toLowerCase().includes(t)) score += 0.5;
        if ((m.companyNames || []).some((c) => c.toLowerCase().includes(t))) score += 1;
        if ((m.eventNames || []).some((e) => e.toLowerCase().includes(t))) score += 1;
      }

      return { ...m, relevanceScore: score / terms.length };
    })
    // [변경 2026-04-05] 0% 필터링 제거 — boost만 있는 결과도 표시 (파일명/회사명 매칭은 텍스트 매칭 없이도 점수 있음)
    // .filter((m) => m.relevanceScore > 0)
    .sort((a, b) => b.relevanceScore - a.relevanceScore);

  // 필터 적용
  if (filters) {
    results = applyFilters(results, filters);
  }

  return results;
}

/** 필터 기반 자료 필터링 (패싯 검색) */
function filterMaterials(filters) {
  const db = load();
  let results = db.materials;
  return applyFilters(results, filters);
}

/** 필터 배열 적용 */
function applyFilters(materials, filters) {
  if (!filters) return materials;

  if (filters.eventName) {
    materials = materials.filter((m) =>
      (m.eventNames || []).some((e) => e.includes(filters.eventName))
    );
  }
  if (filters.companyName) {
    materials = materials.filter((m) =>
      (m.companyNames || []).some((c) => c.includes(filters.companyName))
    );
  }
  if (filters.materialType) {
    materials = materials.filter((m) => m.materialType === filters.materialType);
  }
  if (filters.category) {
    materials = materials.filter((m) => m.category === filters.category);
  }
  if (filters.tag) {
    materials = materials.filter((m) => (m.tags || []).includes(filters.tag));
  }
  if (filters.language) {
    materials = materials.filter((m) => m.language === filters.language);
  }

  return materials;
}

/** KMS 통계 (확장 — entity 필드 포함) */
function getStats() {
  const db = load();
  const total = db.materials.length;
  const indexed = db.materials.filter((m) => m.extractedText && m.extractedText.trim()).length;
  const byType = {};
  const byEvent = {};
  const byTag = {};

  for (const m of db.materials) {
    const t = m.materialType || "etc";
    byType[t] = (byType[t] || 0) + 1;

    // event별 통계
    for (const e of m.eventNames || []) {
      byEvent[e] = (byEvent[e] || 0) + 1;
    }

    // 태그별 통계
    for (const tag of m.tags || []) {
      byTag[tag] = (byTag[tag] || 0) + 1;
    }
  }

  // Top 태그
  const topTags = Object.entries(byTag)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([tag, count]) => ({ tag, count }));

  // Top 이벤트
  const topEvents = Object.entries(byEvent)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([event, count]) => ({ event, count }));

  return {
    total,
    indexed,
    byType,
    byEvent: topEvents,
    topTags,
    updatedAt: db.updatedAt,
  };
}

/** 자료 삭제 */
function deleteMaterial(id) {
  const db = load();
  db.materials = db.materials.filter((m) => m.id !== id);
  save(db);
  return db;
}

/** 자료의 AI 마크다운 업데이트 — 2026-04-05 */
function updateMaterialAiMarkdown(id, aiMarkdown) {
  const db = load();
  const idx = db.materials.findIndex((m) => m.id === id);
  if (idx >= 0) {
    db.materials[idx].aiMarkdown = aiMarkdown;
    db.materials[idx].updatedAt = new Date().toISOString();
    save(db);
    return db.materials[idx];
  }
  return null;
}

/** 공급자별 저장된 API 키 조회 (미저장 시 빈 문자열) */
function getApiKey(provider) {
  const db = load();
  ensureApiKeys(db);
  if (!provider) {
    return db.apiKeys.gemini || db.apiKeys.gpt || db.apiKeys.claude || "";
  }
  return db.apiKeys[provider] || "";
}

/** 공급자별 API 키 저장 또는 삭제(apiKey 빈 문자열) */
function setApiKey(provider, apiKey) {
  if (!provider) return false;
  const db = load();
  ensureApiKeys(db);
  db.apiKeys[provider] = (apiKey && String(apiKey).trim()) || "";
  save(db);
  return true;
}

/** .env 등 외부 맵에서 apiKeys로 일회 마이그레이션 (이미 값이 있으면 덮어쓰지 않음) */
function migrateApiKeysFromEnvMap(envMap) {
  if (!envMap || typeof envMap !== "object") return;
  const db = load();
  ensureApiKeys(db);
  let changed = false;
  const trySet = (provider, value) => {
    const v = (value && String(value).trim()) || "";
    if (!v || db.apiKeys[provider]) return;
    db.apiKeys[provider] = v;
    changed = true;
  };
  trySet("gemini", envMap.GEMINI_API_KEY);
  trySet("gpt", envMap.GPT_API_KEY);
  trySet("claude", envMap.CLAUDE_API_KEY);
  const legacy = envMap.API_KEY && String(envMap.API_KEY).trim();
  if (legacy) {
    if (!db.apiKeys.gpt && legacy.startsWith("sk-") && !legacy.startsWith("sk-ant")) trySet("gpt", legacy);
    if (!db.apiKeys.claude && legacy.startsWith("sk-ant")) trySet("claude", legacy);
    if (!db.apiKeys.gemini && legacy.startsWith("AIza")) trySet("gemini", legacy);
  }
  if (changed) save(db);
}

/** 호환용: 대문자 환경변수 형태 객체 */
function getAllApiKeysRecord() {
  const db = load();
  ensureApiKeys(db);
  const out = {};
  for (const p of API_KEY_PROVIDERS) {
    const v = db.apiKeys[p];
    if (v) out[p.toUpperCase() + "_API_KEY"] = v;
  }
  return out;
}

module.exports = {
  load,
  save,
  upsertMaterial,
  updateMaterialAiMarkdown,
  getAllMaterials,
  searchMaterials,
  filterMaterials,
  applyFilters,
  deleteMaterial,
  getStats: getStats,
  getApiKey,
  setApiKey,
  migrateApiKeysFromEnvMap,
  getAllApiKeysRecord,
};
