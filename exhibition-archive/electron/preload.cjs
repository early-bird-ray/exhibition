const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("eaPlatform", {
  platform: process.platform,
});

contextBridge.exposeInMainWorld("eaArchive", {
  // ── 프로젝트/폴더 관리 ──
  getProjectFolder: () => ipcRenderer.invoke("get-project-folder"),
  openProjectFolder: () => ipcRenderer.invoke("open-project-folder"),
  selectProjectFolder: () => ipcRenderer.invoke("select-project-folder"),

  // ── API 키 — kms-index.json apiKeys (연결 테스트 성공 시 저장)
  getApiKey: (provider) => ipcRenderer.invoke("get-api-key", provider),
  setApiKey: (provider, apiKey) => ipcRenderer.invoke("set-api-key", provider, apiKey),
  getAllApiKeys: () => ipcRenderer.invoke("get-all-api-keys"),

  // ── 인덱싱 ──
  scanFolder: (folderPath) => ipcRenderer.invoke("scan-folder", folderPath),
  indexFile: (filePath, projectFolder) => ipcRenderer.invoke("index-file", filePath, projectFolder),
  indexAllNew: (folderPath) => ipcRenderer.invoke("index-all-new", folderPath),
  indexPickedFiles: () => ipcRenderer.invoke("index-picked-files"),

  // ── 인덱싱 진행 리스너 ──
  onIndexProgress: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on("index-progress", handler);
    return () => ipcRenderer.removeListener("index-progress", handler);
  },

  // ── 자료 관리 ──
  getMaterials: () => ipcRenderer.invoke("get-materials"),
  searchMaterials: (query, filters) => ipcRenderer.invoke("search-materials", query, filters),
  deleteMaterial: (id) => ipcRenderer.invoke("delete-material", id),
  getStats: () => ipcRenderer.invoke("get-stats"),
  reindexFile: (id) => ipcRenderer.invoke("reindex-file", id),
  readImageBase64: (filePath) => ipcRenderer.invoke("read-image-base64", filePath),
  updateMaterialAiMarkdown: (id, aiMarkdown) => ipcRenderer.invoke("update-material-ai-markdown", id, aiMarkdown),
  openFile: (filePath) => ipcRenderer.invoke("open-file", filePath),

  // ── 폴더 와쳐 (2026-04-05) ──
  watcherStart: (folderPath) => ipcRenderer.invoke("watcher-start", folderPath),
  watcherStop: () => ipcRenderer.invoke("watcher-stop"),
  watcherStatus: () => ipcRenderer.invoke("watcher-status"),
  watcherPending: () => ipcRenderer.invoke("watcher-pending"),
  watcherClearPending: (filePath) => ipcRenderer.invoke("watcher-clear-pending", filePath),
  onWatcherFileAdded: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on("watcher-file-added", handler);
    return () => ipcRenderer.removeListener("watcher-file-added", handler);
  },
  onWatcherFileChanged: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on("watcher-file-changed", handler);
    return () => ipcRenderer.removeListener("watcher-file-changed", handler);
  },
  onWatcherFileDeleted: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on("watcher-file-deleted", handler);
    return () => ipcRenderer.removeListener("watcher-file-deleted", handler);
  },

  // ── 내보내기 (2026-04-05) ──
  exportMaterials: (options) => ipcRenderer.invoke("export-materials", options),
  exportMaterialString: (id) => ipcRenderer.invoke("export-material-string", id),

  // ── Batch Re-indexing (2026-04-05) ──
  reindexAllEntities: () => ipcRenderer.invoke("reindex-all-entities"),

  // ── LLM Request Proxy (2026-04-05) ──
  llmRequest: (options) => ipcRenderer.invoke("llm-request", options),

  // ── Saved Markdown DB (2026-04-05) ──
  savedMdInitFolders: () => ipcRenderer.invoke("savedMd-initFolders"),
  savedMdSave: (opts) => ipcRenderer.invoke("savedMd-save", opts),
  savedMdChangeCategory: (entryId, newCategory) => ipcRenderer.invoke("savedMd-changeCategory", entryId, newCategory),
  savedMdGetAll: () => ipcRenderer.invoke("savedMd-getAll"),
  savedMdGet: (entryId) => ipcRenderer.invoke("savedMd-get", entryId),
  savedMdStats: () => ipcRenderer.invoke("savedMd-stats"),
  savedMdBuildRecommendPrompt: (markdownContent) => ipcRenderer.invoke("savedMd-buildRecommendPrompt", markdownContent),
  savedMdCategories: () => ipcRenderer.invoke("savedMd-categories"),
});
