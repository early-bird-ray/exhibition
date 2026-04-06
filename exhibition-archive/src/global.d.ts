export {};

interface IndexProgress {
  current: number;
  total: number;
  fileName: string;
  done: boolean;
  error?: string;
}

interface ScanResult {
  files: Array<{
    path: string;
    name: string;
    isNew: boolean;
    ext: string;
  }>;
  totalCount: number;
  newCount: number;
  existingCount: number;
}

interface MaterialRecord {
  id: string;
  filePath: string;
  relativePath: string;
  fileName: string;
  category: string;
  materialType: string;
  extractedText: string;
  fileSize: number;
  fileModified: string;
  ocrDone: boolean;
  tags: string[];
  aiMarkdown?: string;
  createdAt: string;
  updatedAt: string;
  relevanceScore?: number;
}

interface KmsStats {
  total: number;
  indexed: number;
  byType: Record<string, number>;
  updatedAt: string;
}

declare global {
  interface Window {
    eaPlatform?: {
      platform: NodeJS.Platform;
    };
    eaArchive?: {
      getProjectFolder: () => Promise<string>;
      openProjectFolder: () => Promise<boolean | { ok: boolean; error?: string }>;
      selectProjectFolder: () => Promise<string | null>;
      scanFolder: (folderPath?: string) => Promise<ScanResult>;
      indexFile: (filePath: string, projectFolder?: string) => Promise<MaterialRecord>;
      indexAllNew: (folderPath?: string) => Promise<{ indexed: number; total: number }>;
      onIndexProgress: (callback: (data: IndexProgress) => void) => () => void;
      getMaterials: () => Promise<MaterialRecord[]>;
      searchMaterials: (query?: string, filters?: Record<string, string>) => Promise<MaterialRecord[]>;
      deleteMaterial: (id: string) => Promise<boolean>;
      getStats: () => Promise<KmsStats>;
      readImageBase64: (filePath: string) => Promise<{ base64: string; mimeType: string; error: string | null }>;
      updateMaterialAiMarkdown: (id: string, aiMarkdown: string) => Promise<MaterialRecord | null>;
      updateMaterialExtractedText: (id: string, text: string) => Promise<{ success: boolean }>;
      openFile: (filePath: string) => Promise<boolean | { ok: boolean; error?: string }>;
      indexPickedFiles: () => Promise<{ indexed: number; total: number }>;
      reindexFile?: (id: string) => Promise<MaterialRecord | null>;

      // ── API 키 — Electron: kms-index.json / 브라우저: 공급자별 localStorage
      getApiKey: (provider: string) => Promise<string>;
      /** 연결 테스트 성공(또는 키 비움) 시 호출 — 영속 저장 */
      setApiKey: (provider: string, apiKey: string) => Promise<boolean>;
      /** 모든 저장된 API 키 조회 */
      getAllApiKeys: () => Promise<Record<string, string>>;

      /** LLM API 요청 프록시 (CORS 우회) */
      llmRequest?: (options: {
        url: string;
        method?: string;
        headers?: Record<string, string>;
        body?: any;
      }) => Promise<{
        ok: boolean;
        status: number;
        data: any;
        error: string | null;
      }>;

      // ── Saved Markdown DB (2026-04-05) ──
      savedMdInitFolders: () => Promise<{ success: boolean; baseFolder: string }>;
      savedMdSave: (opts: {
        aiMarkdown: string;
        recommendedCategory: string;
        originalMaterialId?: string;
        metadata?: Record<string, any>;
      }) => Promise<{ success: boolean; entryId: string; filePath: string; relativePath: string; category: string; error?: string }>;
      savedMdChangeCategory: (entryId: string, newCategory: string) => Promise<{ success: boolean; entry?: any; error?: string }>;
      savedMdGetAll: () => Promise<any[]>;
      savedMdGet: (entryId: string) => Promise<any | null>;
      savedMdStats: () => Promise<{ total: number; byCategory: Record<string, number>; lastSaved: string | null }>;
      savedMdBuildRecommendPrompt: (markdownContent: string) => Promise<string>;
      savedMdCategories: () => Promise<Array<{ id: string; label: string }>>;
    };
  }
}
