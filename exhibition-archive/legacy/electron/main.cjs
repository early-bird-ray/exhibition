const { app, BrowserWindow, ipcMain, shell, dialog } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");

const isDev = process.env.NODE_ENV === "development" || !app.isPackaged;
// [신규 2026-04-05] Watcher + Exporter 인스턴스
const { FolderWatcher } = require('./watcher.cjs');
const { exportAll } = require('./exporter.cjs');

let folderWatcher = null;

function getWatcher() {
  if (!folderWatcher) {
    folderWatcher = new FolderWatcher({
      onFileAdded: (info) => {
        BrowserWindow.getAllWindows().forEach((win) => {
          win.webContents.send('watcher-file-added', info);
        });
      },
      onFileChanged: (info) => {
        BrowserWindow.getAllWindows().forEach((win) => {
          win.webContents.send('watcher-file-changed', info);
        });
      },
      onFileDeleted: (info) => {
        BrowserWindow.getAllWindows().forEach((win) => {
          win.webContents.send('watcher-file-deleted', info);
        });
      },
      onError: (msg) => { console.error('[watcher] Error:', msg); },
    });
  }
  return folderWatcher;
}

/* ── .env API 키 관리 (마이그레이션용 — 저장은 kms-index.json apiKeys) ── */
const ENV_FILENAME = ".env";

function getEnvPath() {
  const userDataDir = app.getPath("userData");
  return path.join(userDataDir, ENV_FILENAME);
}

function readEnvFile() {
  const envPath = getEnvPath();
  if (!fs.existsSync(envPath)) {
    return {};
  }
  try {
    const content = fs.readFileSync(envPath, "utf-8");
    const result = {};
    for (const line of content.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx < 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      const value = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, "");
      result[key] = value;
    }
    return result;
  } catch {
    return {};
  }
}

/* ── 기본 프로젝트 폴더 경로 ── */
function getDefaultProjectFolder() {
  // [변경 2026-04-05] start.bat과 같은 폴더(프로젝트 루트)/저장소
  const folder = path.join(app.getAppPath(), "저장소");
  // 폴더가 없으면 자동 생성
  if (!fs.existsSync(folder)) {
    try {
      fs.mkdirSync(folder, { recursive: true });
      console.log("[getDefaultProjectFolder] 저장소 폴더 생성됨:", folder);
    } catch (err) {
      console.error("[getDefaultProjectFolder] 저장소 폴더 생성 실패:", err.message);
    }
  }
  return folder;
}

function ensureProjectFolder(folderPath) {
  try {
    const subs = ["명함", "브로슈어", "PDF", "메모", "기타"];
    for (const sub of subs) {
      const dir = path.join(folderPath, sub);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    }
  } catch (err) {
    console.error("[main] 프로젝트 폴더 생성 실패:", err.message);
  }
}

/* ── 윈도우 생성 ── */
function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
    title: "전시 자료 아카이브",
    show: false,
  });

  win.once("ready-to-show", () => win.show());

  if (isDev) {
    win.loadURL("http://127.0.0.1:5173");
  } else {
    win.loadFile(path.join(__dirname, "../dist/index.html"));
  }
}

app.whenReady().then(() => {
  ensureProjectFolder(getDefaultProjectFolder());
  registerIpcHandlers();
  createWindow();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

/* ── IPC 핸들러 등록 ── */
function registerIpcHandlers() {
  const db = require("./db.cjs");
  const indexer = require("./indexer.cjs");

  /* 기존 userData .env 키 → KMS JSON(apiKeys) 일회 이전 */
  try {
    db.migrateApiKeysFromEnvMap(readEnvFile());
  } catch (e) {
    console.error("[main] API 키 마이그레이션 실패:", e.message);
  }

  /** 프로젝트 폴더 경로 반환 */
  ipcMain.handle("get-project-folder", () => {
    return getDefaultProjectFolder().replace(/\\/g, "/");
  });

  /** 프로젝트 폴더를 파일 탐색기에서 열기 */
  ipcMain.handle("open-project-folder", async () => {
    const folder = getDefaultProjectFolder();
    try {
      ensureProjectFolder(folder);
      if (!fs.existsSync(folder)) {
        return { ok: false, error: "프로젝트 폴더가 없습니다. 앱이 폴더를 만들었는지 확인해 주세요." };
      }
      const err = await shell.openPath(folder);
      return err ? { ok: false, error: err } : { ok: true };
    } catch (e) {
      return { ok: false, error: e.message || String(e) };
    }
  });

  /** 사용자가 다른 폴더를 선택 */
  ipcMain.handle("select-project-folder", async () => {
    const result = await dialog.showOpenDialog({
      properties: ["openDirectory"],
      title: "프로젝트 폴더 선택",
    });
    if (result.canceled || !result.filePaths.length) return null;
    return result.filePaths[0].replace(/\\/g, "/");
  });

  /** 폴더 스캔 — 새 파일 목록 반환 */
  ipcMain.handle("scan-folder", (_event, folderPath) => {
    const folder = folderPath || getDefaultProjectFolder();
    if (!fs.existsSync(folder)) return { files: [], totalCount: 0, newCount: 0, existingCount: 0 };

    const allFiles = indexer.scanFolder(folder);
    const existing = new Set(db.getAllMaterials().map((m) => m.filePath));

    const newFiles = allFiles.filter((f) => !existing.has(f.replace(/\\/g, "/")));
    const existingFiles = allFiles.filter((f) => existing.has(f.replace(/\\/g, "/")));

    return {
      files: allFiles.map((f) => ({
        path: f.replace(/\\/g, "/"),
        name: path.basename(f),
        isNew: !existing.has(f.replace(/\\/g, "/")),
        ext: path.extname(f).toLowerCase(),
      })),
      totalCount: allFiles.length,
      newCount: newFiles.length,
      existingCount: existingFiles.length,
    };
  });

  /** 파일 인덱싱 (1건) */
  ipcMain.handle("index-file", async (_event, filePath, projectFolder) => {
    try {
      const folder = projectFolder || getDefaultProjectFolder();
      const material = await indexer.indexFile(filePath, folder);
      db.upsertMaterial(material);
      const fpNorm = material.filePath.replace(/\\/g, "/");
      return db.getAllMaterials().find((m) => m.filePath.replace(/\\/g, "/") === fpNorm) || material;
    } catch (err) {
      console.error(`[main] 단건 인덱싱 실패: ${filePath}`, err.message);
      throw err;
    }
  });

  /** 전체 새 파일 일괄 인덱싱 — 진행 상황을 이벤트로 전송 */
  ipcMain.handle("index-all-new", async (event, folderPath) => {
    const folder = folderPath || getDefaultProjectFolder();
    if (!fs.existsSync(folder)) return { indexed: 0, total: 0 };

    const allFiles = indexer.scanFolder(folder);
    const existing = new Set(db.getAllMaterials().map((m) => m.filePath));
    const newFiles = allFiles.filter((f) => !existing.has(f.replace(/\\/g, "/")));

    let indexed = 0;
    for (let i = 0; i < newFiles.length; i++) {
      const filePath = newFiles[i];
      const isLast = i === newFiles.length - 1;
      try {
        const material = await indexer.indexFile(filePath, folder);
        db.upsertMaterial(material);
        indexed++;
        event.sender.send("index-progress", {
          current: indexed,
          total: newFiles.length,
          fileName: path.basename(filePath),
          done: isLast,
        });
      } catch (err) {
        console.error(`[main] 인덱싱 실패: ${filePath}`, err.message);
        event.sender.send("index-progress", {
          current: indexed,
          total: newFiles.length,
          fileName: path.basename(filePath),
          error: err.message,
          done: isLast,
        });
      }
    }

    return { indexed, total: newFiles.length };
  });

  /** 전체 자료 목록 */
  ipcMain.handle("get-materials", () => {
    return db.getAllMaterials();
  });

  /** 키워드 검색 (필터 지원 — 2026-04-05) */
  ipcMain.handle("search-materials", (_event, query, filters) => {
    return db.searchMaterials(query, filters);
  });

  /** 자료 삭제 */
  ipcMain.handle("delete-material", (_event, id) => {
    db.deleteMaterial(id);
    return true;
  });

  /** KMS 통계 */
  ipcMain.handle("get-stats", () => {
    return db.getStats();
  });

  /** AI 마크다운 저장 (2026-04-05) */
  ipcMain.handle("update-material-ai-markdown", (_event, id, aiMarkdown) => {
    return db.updateMaterialAiMarkdown(id, aiMarkdown);
  });

  /** 이미지 파일 → base64 변환 */
  ipcMain.handle("read-image-base64", (_event, filePath) => {
    try {
      const normalizedPath = filePath.replace(/\//g, path.sep);
      if (!fs.existsSync(normalizedPath)) {
        return { base64: "", mimeType: "", error: "파일을 찾을 수 없습니다." };
      }
      const buffer = fs.readFileSync(normalizedPath);
      const ext = path.extname(normalizedPath).toLowerCase();
      const mimeMap = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".gif": "image/gif",
        ".webp": "image/webp",
        ".bmp": "image/bmp",
        ".tiff": "image/tiff",
        ".tif": "image/tiff",
      };
      const mimeType = mimeMap[ext] || "image/png";
      return { base64: buffer.toString("base64"), mimeType, error: null };
    } catch (err) {
      console.error("[main] 이미지 읽기 실패:", err.message);
      return { base64: "", mimeType: "", error: err.message };
    }
  });

  /** 파일 선택 후 개별 인덱싱 */
  ipcMain.handle("index-picked-files", async (event) => {
    const result = await dialog.showOpenDialog({
      properties: ["openFile", "multiSelections"],
      title: "인덱싱할 파일 선택",
      filters: [
        { name: "이미지/PDF", extensions: ["jpg", "jpeg", "png", "bmp", "tiff", "tif", "webp", "pdf"] },
      ],
    });
    if (result.canceled || !result.filePaths.length) return { indexed: 0, total: 0 };

    const folder = getDefaultProjectFolder();
    let indexed = 0;
    const total = result.filePaths.length;

    for (let i = 0; i < total; i++) {
      const filePath = result.filePaths[i];
      try {
        const material = await indexer.indexFile(filePath, folder);
        db.upsertMaterial(material);
        indexed++;
        event.sender.send("index-progress", {
          current: indexed,
          total,
          fileName: path.basename(filePath),
          done: i === total - 1,
        });
      } catch (err) {
        console.error(`[main] 파일 인덱싱 실패: ${filePath}`, err.message);
        event.sender.send("index-progress", {
          current: indexed,
          total,
          fileName: path.basename(filePath),
          error: err.message,
          done: i === total - 1,
        });
      }
    }

    return { indexed, total };
  });

  /** 자료 재인덱싱 (1건) */
  ipcMain.handle("reindex-file", async (_event, id) => {
    try {
      const materials = db.getAllMaterials();
      const material = materials.find((m) => m.id === id);
      if (!material) return null;

      const filePath = material.filePath.replace(/\//g, path.sep);
      if (!fs.existsSync(filePath)) return null;

      const folder = getDefaultProjectFolder();
      const updated = await indexer.indexFile(filePath, folder);
      db.upsertMaterial(updated);
      return db.getAllMaterials().find((m) => m.id === id) || null;
    } catch (err) {
      console.error(`[main] 재인덱싱 실패: ${id}`, err.message);
      return null;
    }
  });
  /** 폴더 와쳐 시작 — 2026-04-05 */
  /** KMS(kms-index.json)에서 API 키 읽기 — 디폴트 키 없음, 사용자 저장분만 */
  ipcMain.handle("get-api-key", (_event, provider) => {
    return db.getApiKey(provider);
  });

  /** 연결 확정 시에만 렌더러에서 호출 — KMS apiKeys에 저장 */
  ipcMain.handle("set-api-key", (_event, provider, apiKey) => {
    return db.setApiKey(provider, apiKey);
  });

  ipcMain.handle("get-all-api-keys", () => {
    return db.getAllApiKeysRecord();
  });

ipcMain.handle("watcher-start", (_event, folderPath) => {
    const watcher = getWatcher();
    return watcher.start(folderPath || getDefaultProjectFolder());
  });

  /** 폴더 와쳐 중지 */
  ipcMain.handle("watcher-stop", () => {
    const watcher = getWatcher();
    watcher.stop();
    return true;
  });

  /** 폴더 와쳐 상태 */
  ipcMain.handle("watcher-status", () => {
    const watcher = getWatcher();
    return {
      enabled: watcher.enabled,
      folderPath: watcher.folderPath || null,
      pendingCount: watcher.getPendingFiles().length,
    };
  });

  /** 폴더 와쳐 대기 파일 목록 */
  ipcMain.handle("watcher-pending", () => {
    const watcher = getWatcher();
    return watcher.getPendingFiles();
  });

  /** 폴더 와쳐 대기 파일 인덱싱 후 정리 */
  ipcMain.handle("watcher-clear-pending", (_event, filePath) => {
    const watcher = getWatcher();
    watcher.removePending(filePath);
    return true;
  });

  /** 자료 일괄 내보내기 — 2026-04-05 */
  ipcMain.handle("export-materials", async (_event, options) => {
    const {
      materialIds,
      exportFolder,
      subfolderByType,
      copyOriginal,
      includeAiMarkdown,
    } = options || {};

    const dbLocal = require("./db.cjs");
    let materials = dbLocal.getAllMaterials();

    if (materialIds && materialIds.length > 0) {
      const idSet = new Set(materialIds);
      materials = materials.filter((m) => idSet.has(m.id));
    }

    let targetFolder = exportFolder;
    if (!targetFolder) {
      const result = await dialog.showOpenDialog({
        properties: ["openDirectory"],
        title: "내보내기 폴더 선택",
      });
      if (result.canceled || !result.filePaths.length) {
        return { success: 0, failed: 0, errors: ["Cancelled"] };
      }
      targetFolder = result.filePaths[0];
    }

    const result = exportAll(materials, targetFolder, {
      subfolderByType: !!subfolderByType,
      copyOriginal: !!copyOriginal,
      includeAiMarkdown: !!includeAiMarkdown,
    });

    return result;
  });

  /** 단일 자료 Markdown 문자열 내보내기 */
  ipcMain.handle("export-material-string", (_event, id) => {
    const dbLocal = require("./db.cjs");
    const materials = dbLocal.getAllMaterials();
    const material = materials.find((m) => m.id === id);
    if (!material) return null;

    const { exportToString } = require("./exporter.cjs");
    return exportToString(material, {
      includeOcrText: true,
      includeMetadata: true,
    });
  });

  /** 원본 파일 열기 (기본 앱). 실패 시 오류 문자열로 진단 가능 */
  ipcMain.handle("open-file", async (_event, filePath) => {
    if (!filePath || typeof filePath !== "string") {
      return { ok: false, error: "파일 경로가 없습니다." };
    }
    let normalized = filePath.trim().replace(/\//g, path.sep);
    try {
      if (!path.isAbsolute(normalized)) {
        normalized = path.join(getDefaultProjectFolder(), normalized);
      }
      normalized = path.resolve(normalized);
    } catch {
      return { ok: false, error: "파일 경로 형식이 올바르지 않습니다." };
    }
    if (!fs.existsSync(normalized)) {
      return {
        ok: false,
        error: "파일을 찾을 수 없습니다. 원본이 프로젝트 폴더 안에 복사·보관되는지, 이동·삭제되지 않았는지 확인해 주세요.",
      };
    }
    try {
      const err = await shell.openPath(normalized);
      if (err) return { ok: false, error: err };
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e.message || String(e) };
    }
  });

  /** Batch re-indexing — 전체 자료 entity 재추출 */
  ipcMain.handle("reindex-all-entities", async (event) => {
    const dbLocal = require("./db.cjs");
    const indexerLocal = require("./indexer.cjs");
    const materials = dbLocal.getAllMaterials();
    const folder = getDefaultProjectFolder();

    let processed = 0;
    let errors = 0;
    const total = materials.length;

    for (let i = 0; i < total; i++) {
      const m = materials[i];
      try {
        const filePath = m.filePath.replace(/\//g, path.sep);
        if (!fs.existsSync(filePath)) {
          errors++;
          continue;
        }

        const updated = await indexerLocal.indexFile(filePath, folder);
        dbLocal.upsertMaterial(updated);
        processed++;

        event.sender.send("index-progress", {
          current: processed,
          total: total,
          fileName: m.fileName,
          done: i === total - 1,
        });
      } catch (err) {
        errors++;
        console.error("[main] reindex-all-entities 실패:", m.fileName, err.message);
      }
    }

    return { processed, errors, total };
  });

  /** LLM API 요청 프록시 — CORS 우회 (2026-04-05) */
  ipcMain.handle("llm-request", async (_event, options) => {
    const { url, method, headers, body } = options;
    try {
      // Node.js v18+ 에서는 내장 fetch 사용 가능
      // 만약 이전 버전이라면 node-fetch 등 별도 패키지 필요
      const response = await fetch(url, {
        method: method || "GET",
        headers,
        body: body ? JSON.stringify(body) : undefined,
      });

      const responseText = await response.text();
      let data = null;
      try {
        data = JSON.parse(responseText);
      } catch {
        data = responseText;
      }

      return {
        ok: response.ok,
        status: response.status,
        data,
        error: response.ok ? null : responseText,
      };
    } catch (err) {
      console.error("[main] LLM Request Proxy Error:", err.message);
      return {
        ok: false,
        status: 500,
        data: null,
        error: err.message,
      };
    }
  });

  /* ── Saved Markdown DB (2026-04-05) ── */
  const savedMdDb = require("./savedMdDb.cjs");

  /** 폴더 초기화 (저장 폴더 + 카테고리 서브폴더) */
  ipcMain.handle("savedMd-initFolders", () => {
    const folder = getDefaultProjectFolder();
    savedMdDb.ensureFolders(folder);
    return { success: true, baseFolder: path.join(folder, "saved-markdowns") };
  });

  /** 마크다운 저장 */
  ipcMain.handle("savedMd-save", (_event, opts) => {
    try {
      const folder = getDefaultProjectFolder();
      console.log("[savedMd-save] === START ===");
      console.log("[savedMd-save] folder:", folder);
      console.log("[savedMd-save] opts:", JSON.stringify(opts));

      // opts 검증
      if (!opts || typeof opts !== 'object') {
        console.error("[savedMd-save] opts is invalid:", opts);
        return { success: false, error: "opts가 유효하지 않습니다: " + JSON.stringify(opts) };
      }
      if (!opts.aiMarkdown || typeof opts.aiMarkdown !== 'string') {
        console.error("[savedMd-save] aiMarkdown is missing or invalid:", opts.aiMarkdown);
        return { success: false, error: "aiMarkdown이 없습니다. AI 마크다운을 먼저 생성해 주세요." };
      }

      const result = savedMdDb.saveMarkdown({ projectFolder: folder, ...opts });
      console.log("[savedMd-save] result:", JSON.stringify(result));
      console.log("[savedMd-save] === END ===");
      return result;
    } catch (err) {
      console.error("[savedMd-save] EXCEPTION:", err.message, err.stack);
      return { success: false, error: err.message + " (stack: " + (err.stack || "").slice(0, 200) + ")" };
    }
  });

  /** 카테고리 변경 */
  ipcMain.handle("savedMd-changeCategory", (_event, entryId, newCategory) => {
    const folder = getDefaultProjectFolder();
    return savedMdDb.changeCategory(folder, entryId, newCategory);
  });

  /** 전체 저장 목록 */
  ipcMain.handle("savedMd-getAll", () => {
    const folder = getDefaultProjectFolder();
    return savedMdDb.getAllSavedMarkdowns(folder);
  });

  /** 단일 조회 */
  ipcMain.handle("savedMd-get", (_event, entryId) => {
    const folder = getDefaultProjectFolder();
    return savedMdDb.getSavedMarkdown(folder, entryId);
  });

  /** 통계 */
  ipcMain.handle("savedMd-stats", () => {
    const folder = getDefaultProjectFolder();
    return savedMdDb.getSavedStats(folder);
  });

  /** 카테고리 추천 프롬프트 생성 */
  ipcMain.handle("savedMd-buildRecommendPrompt", (_event, markdownContent) => {
    return savedMdDb.buildCategoryRecommendPrompt(markdownContent, savedMdDb.CATEGORIES);
  });

  /** 사용 가능한 카테고리 목록 */
  ipcMain.handle("savedMd-categories", () => {
    return savedMdDb.CATEGORIES.map((c) => ({
      id: c,
      label: savedMdDb.CATEGORY_LABELS[c] || c,
    }));
  });
}
