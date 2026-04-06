import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiSettingsForm } from "./components/ApiSettingsForm/ApiSettingsForm";
import { AppShell } from "./components/AppShell/AppShell";
import { EmptyState } from "./components/EmptyState/EmptyState";
import { FilterChip } from "./components/FilterChip/FilterChip";
import { MarkdownViewer } from "./components/MarkdownViewer/MarkdownViewer";
import { MaterialListItem } from "./components/MaterialListItem/MaterialListItem";
import { ProcessingProgress } from "./components/ProcessingProgress/ProcessingProgress";
import { SearchBar } from "./components/SearchBar/SearchBar";
import { SearchResultCard } from "./components/SearchResultCard/SearchResultCard";
import { SaveMarkdownModal } from "./components/SaveMarkdownModal/SaveMarkdownModal";
import { SourceCitationPanel } from "./components/SourceCitationPanel/SourceCitationPanel";
import { StatusBadge } from "./components/StatusBadge/StatusBadge";
import { refineText } from "./lib/llmTextRefiner";
import type { LlmProvider, MaterialType, SearchModeKind } from "./types";
import styles from "./App.module.css";

type Page = "materials" | "search" | "settings";

type MaterialRecord = NonNullable<Window["eaArchive"]> extends { getMaterials: () => Promise<infer T> }
  ? T extends Array<infer U> ? U : never : {
  id: string; filePath: string; relativePath: string; fileName: string;
  category: string; materialType: string; extractedText: string;
  fileSize: number; fileModified: string; ocrDone: boolean; tags: string[];
  createdAt: string; updatedAt: string; relevanceScore?: number;
};
type ScanResult = Awaited<ReturnType<NonNullable<Window["eaArchive"]>["scanFolder"]>>;
type IndexProgress = Parameters<Parameters<NonNullable<Window["eaArchive"]>["onIndexProgress"]>[0]>[0];
type KmsStats = Awaited<ReturnType<NonNullable<Window["eaArchive"]>["getStats"]>> & {
  byEvent?: Array<{ event: string; count: number }>;
  topTags?: Array<{ tag: string; count: number }>;
};

function searchModeForProvider(p: LlmProvider): SearchModeKind {
  return p === "claude" ? "fts" : "vector";
}

const TYPE_LABELS: Record<string, string> = {
  business_card: "명함",
  brochure: "브로슈어",
  pdf: "PDF",
  memo: "메모",
  etc: "기타",
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

function isArchiveOpenOk(r: unknown): boolean {
  if (r === true) return true;
  if (r && typeof r === "object" && "ok" in r) return (r as { ok: boolean }).ok === true;
  return false;
}

function archiveOpenErrorMessage(r: unknown): string | undefined {
  if (r && typeof r === "object" && r !== null && "error" in r) {
    const e = (r as { error?: string }).error;
    return typeof e === "string" && e.trim() ? e : undefined;
  }
  return undefined;
}

export default function App() {
  const [page, setPage] = useState<Page>("materials");

  // [변경 2026-04-05] 공급자별 기본 모델 — 사용자가 선택할 필요 없이 최적 모델 자동 적용
  // Gemini Flash: 1.5M 토큰/월 무료 (추천), GPT-4o-mini: 저렴, Claude Sonnet: 고품질
  const DEFAULT_MODELS: Record<LlmProvider, string> = {
    gemini: "gemini-2.0-flash",   // 무료 티어 1.5M 토큰/월 — TEXT/MD 해석 최적
    gpt: "gpt-4o-mini",           // 저렴 + 빠른 마크다운 변환
    claude: "claude-sonnet-4-20250514", // 고품질 문서 해석
  };

  const [provider, setProvider] = useState<LlmProvider>("gemini");
  const searchMode = useMemo(() => searchModeForProvider(provider), [provider]);

  // [변경 2026-04-05] 각 공급자별 API 키 관리
  const [providerKeys, setProviderKeys] = useState<Record<LlmProvider, string>>({
    gemini: "",
    gpt: "",
    claude: "",
  });

  // 각 공급자별 연결 상태
  const [providerConnStates, setProviderConnStates] = useState<Record<LlmProvider, {
    state: "idle" | "testing" | "success" | "error";
    message?: string;
  }>>({
    gemini: { state: "idle" },
    gpt: { state: "idle" },
    claude: { state: "idle" },
  });

  // 현재 공급자 키 (computed)
  const apiKey = providerKeys[provider];
  const chatModel = useMemo(() => DEFAULT_MODELS[provider], [provider]);

  // === API 키 초기 로드 (자동 로드) ===
  useEffect(() => {
    if (!window.eaArchive) return;
    (async () => {
      const keys: Record<LlmProvider, string> = { gemini: "", gpt: "", claude: "" };
      for (const p of ["gemini", "gpt", "claude"] as LlmProvider[]) {
        let key = (await window.eaArchive!.getApiKey(p)) ?? "";
        
        // [QA 보완 2026-04-05] 잘못된 키 데이터 필터링 (과거의 fallback으로 인한 오염 방지)
        if (key.trim()) {
          const isSk = key.startsWith("sk-");
          const isAiza = key.startsWith("AIza");

          if (p === "gemini" && isSk) key = ""; // Gemini인데 sk-면 무시
          if (p === "claude" && isAiza) key = ""; // Claude인데 AIza면 무시
          if (p === "gpt" && isAiza) key = "";   // GPT인데 AIza면 무시
        }
        
        keys[p] = key;
      }
      setProviderKeys(keys);
    })();
  }, []);

  // API 키 입력은 화면 상태만 갱신. 영속 저장은 연결 테스트 성공 시에만 수행(빈 값은 즉시 저장소에서 삭제).
  const handleApiKeyChange = useCallback((p: LlmProvider, key: string) => {
    setProviderKeys((prev) => ({ ...prev, [p]: key }));
    setProviderConnStates((prev) => ({ ...prev, [p]: { state: "idle" } }));
    if (!window.eaArchive) return;
    if (!key.trim()) void window.eaArchive.setApiKey(p, "");
  }, []);

  // 공급자 선택 변경
  const handleProviderChange = useCallback((p: LlmProvider) => {
    setProvider(p);
  }, []);

  // [변경 2026-04-05] 공급자별 연결 테스트 — 선택된 공급자만 테스트
  const testConnection = useCallback(async (p: LlmProvider) => {
    const key = providerKeys[p];
    if (!key.trim()) return;

    setProviderConnStates((prev) => ({ ...prev, [p]: { state: "testing" } }));

    try {
      if (p === "gemini") {
        const url = "https://generativelanguage.googleapis.com/v1beta/models?key=" + key;
        const res = window.eaArchive?.llmRequest 
          ? await window.eaArchive.llmRequest({ url })
          : await fetch(url).then(r => r.ok ? { ok: true } : { ok: false, status: r.status });

        if (res.ok) {
          if (window.eaArchive) await window.eaArchive.setApiKey(p, key.trim());
          setProviderConnStates((prev) => ({ ...prev, [p]: { state: "success", message: "Gemini 연결 성공 · 로컬 DB에 저장됨" } }));
        } else if (res.status === 400 || res.status === 401 || res.status === 403) {
          const msg = key.startsWith("sk-")
            ? "OpenAI/Claude 키를 입력한 것 같습니다."
            : "Gemini API 키가 유효하지 않습니다.";
          setProviderConnStates((prev) => ({ ...prev, [p]: { state: "error", message: msg } }));
        } else {
          setProviderConnStates((prev) => ({ ...prev, [p]: { state: "error", message: `Gemini 연결 실패 (${res.status})` } }));
        }
      } else if (p === "gpt") {
        const url = "https://api.openai.com/v1/models";
        const headers = { Authorization: "Bearer " + key };
        
        const res = window.eaArchive?.llmRequest
          ? await window.eaArchive.llmRequest({ url, headers })
          : await fetch(url, { headers }).then(r => r.ok ? { ok: true } : { ok: false, status: r.status });

        if (res.ok) {
          if (window.eaArchive) await window.eaArchive.setApiKey(p, key.trim());
          setProviderConnStates((prev) => ({ ...prev, [p]: { state: "success", message: "OpenAI 연결 성공 · 로컬 DB에 저장됨" } }));
        } else {
          setProviderConnStates((prev) => ({ ...prev, [p]: { state: "error", message: "OpenAI API 키가 유효하지 않습니다." } }));
        }
      } else if (p === "claude") {
        const url = "https://api.anthropic.com/v1/messages";
        const headers = {
          "Content-Type": "application/json",
          "x-api-key": key,
          "anthropic-version": "2023-06-01",
        };
        const body = { 
          model: "claude-haiku-4-5-20251001",
          max_tokens: 1,
          messages: [{ role: "user", content: "ping" }] 
        };

        const res = window.eaArchive?.llmRequest
          ? await window.eaArchive.llmRequest({ url, method: "POST", headers, body })
          : await fetch(url, {
              method: "POST",
              headers: { ...headers, "anthropic-dangerous-direct-browser-access": "true" },
              body: JSON.stringify(body),
            }).then(r => r.ok ? { ok: true } : { ok: false, status: r.status });

        if (res.ok) {
          if (window.eaArchive) await window.eaArchive.setApiKey(p, key.trim());
          setProviderConnStates((prev) => ({ ...prev, [p]: { state: "success", message: "Claude 연결 성공 · 로컬 DB에 저장됨" } }));
        } else if (res.status === 401 || res.status === 403) {
          setProviderConnStates((prev) => ({ ...prev, [p]: { state: "error", message: "Claude API 키가 유효하지 않습니다." } }));
        } else {
          const detail = (res as { error?: string }).error?.slice(0, 300) ?? "";
          console.error("[Claude test] error body:", (res as { error?: string }).error);
          setProviderConnStates((prev) => ({ ...prev, [p]: { state: "error", message: `Claude 연결 실패 (${res.status}) ${detail}` } }));
        }
      }
    } catch (err) {
      setProviderConnStates((prev) => ({ ...prev, [p]: { state: "error", message: "네트워크 오류" } }));
    }
  }, [providerKeys]);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchLoading, setSearchLoading] = useState(false);
  const [resultState, setResultState] = useState<"idle" | "has-results" | "no-results">("idle");
  const [searchResults, setSearchResults] = useState<MaterialRecord[]>([]);

  // [신규 2026-04-05] 패싯 검색 필터 상태
  const [activeFilters, setActiveFilters] = useState<{
    eventName?: string;
    companyName?: string;
    materialType?: string;
    tag?: string;
    language?: string;
  }>({});

  const [selectedMaterial, setSelectedMaterial] = useState<MaterialRecord | null>(null);
  const [detailView, setDetailView] = useState<"source" | "markdown">("source");
  const [aiMarkdown, setAiMarkdown] = useState<string>("");
  const [isRefining, setIsRefining] = useState(false);
  const [refineError, setRefineError] = useState<string>("");
  const [originalOpenError, setOriginalOpenError] = useState<string>("");

  // [신규 2026-04-05] 저장 모달 상태
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [recommendedCategory, setRecommendedCategory] = useState<string>("etc");
  const [savedMdId, setSavedMdId] = useState<string | null>(null); // 이미 저장된 ID

  // 자료 변경 시 AI 마크다운 로드 (이미 생성된 적 있으면 바로 마크다운 뷰 표시)
  useEffect(() => {
    setRefineError("");
    setOriginalOpenError("");
    if (selectedMaterial?.aiMarkdown) {
      setAiMarkdown(selectedMaterial.aiMarkdown);
      setDetailView("markdown");
    } else {
      setAiMarkdown("");
      setDetailView("source");
    }
  }, [selectedMaterial]);

  // === AI 마크다운 생성 (OCR 텍스트 → LLM 마크다운 변환) ===
  const handleGenerateAiMarkdown = useCallback(async () => {
    if (!selectedMaterial) return;
    // 이미 생성된 결과가 있으면 탭만 전환
    if (aiMarkdown) {
      setDetailView("markdown");
      return;
    }
    if (!apiKey) {
      setRefineError("설정에서 API Key를 먼저 입력해 주세요.");
      setDetailView("markdown");
      return;
    }
    if (!selectedMaterial.extractedText?.trim()) {
      setRefineError("OCR 텍스트가 없습니다. 먼저 폴더 스캔으로 텍스트를 추출해 주세요.");
      setDetailView("markdown");
      return;
    }

    setIsRefining(true);
    setRefineError("");
    setDetailView("markdown");

    try {
      const result = await refineText({
        provider,
        apiKey,
        model: chatModel,
        rawText: selectedMaterial.extractedText,
        fileName: selectedMaterial.fileName,
      });

      if (result.success) {
        setAiMarkdown(result.markdown);
        // [신규 2026-04-05] 로컬 DB에 영구 저장하여 다음 검색 시 바로 보이기
        if (window.eaArchive?.updateMaterialAiMarkdown) {
          await window.eaArchive.updateMaterialAiMarkdown(selectedMaterial.id, result.markdown);
          // 목록 최신화 (메모리 내 객체도 업데이트)
          selectedMaterial.aiMarkdown = result.markdown;
        }
      } else {
        setRefineError(result.error || "텍스트 정리 실패");
      }
    } catch (err) {
      setRefineError(`오류: ${err instanceof Error ? err.message : String(err)}`);
    }
    setIsRefining(false);
  }, [selectedMaterial, provider, apiKey, chatModel, aiMarkdown]);

  // === AI 마크다운 저장 핸들러 (모달에서 호출)
  const handleSaveMarkdown = useCallback(async () => {
    if (!aiMarkdown || !window.eaArchive) return;

    try {
      const result = await window.eaArchive.savedMdSave({
        aiMarkdown,
        recommendedCategory,
        originalMaterialId: selectedMaterial?.id,
        metadata: {
          fileName: selectedMaterial?.fileName,
          tags: selectedMaterial?.tags,
        },
      });

      if (result.success) {
        setSavedMdId(result.entryId);
        setShowSaveModal(false);
        alert(`💾 저장 완료!\n카테고리: ${recommendedCategory}\n파일: ${result.relativePath}`);
      } else {
        // result.error가 undefined일 수 있으므로 디버그 정보 포함
        const debugInfo = result.error
          ? result.error
          : `알 수 없는 오류 (result=${JSON.stringify(result).slice(0, 100)})`;
        console.error("[handleSaveMarkdown] 저장 실패:", result, debugInfo);
        alert(`저장 실패: ${debugInfo}`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("[handleSaveMarkdown] IPC 예외:", err);
      alert(`저장 중 예외: ${msg}`);
    }
  }, [aiMarkdown, recommendedCategory, selectedMaterial]);

  // === AI 마크다운 삭제 핸들러 (모달에서 호출)
  const handleDiscardMarkdown = useCallback(() => {
    setAiMarkdown("");
    setSavedMdId(null);
    setShowSaveModal(false);
    setDetailView("source");
  }, []);

  // === 저장 모달 열기 (AI 마크다운 생성 완료 후)
  const handleOpenSaveModal = useCallback(() => {
    if (!aiMarkdown) return;
    setShowSaveModal(true);
  }, [aiMarkdown]);

  // === 원본 파일 열기 (Electron: 기본 앱 / 브라우저: blob 미리보기) ===
  const handleOpenOriginal = useCallback(async (path?: string) => {
    const target = (path ?? selectedMaterial?.filePath)?.trim();
    const api = window.eaArchive;
    setOriginalOpenError("");
    if (!target) {
      setOriginalOpenError("원본 경로가 없습니다.");
      return;
    }
    if (!api?.openFile) {
      setOriginalOpenError("이 환경에서는 원본을 열 수 없습니다.");
      return;
    }
    try {
      const r = await api.openFile(target);
      if (!isArchiveOpenOk(r)) {
        setOriginalOpenError(
          archiveOpenErrorMessage(r) ?? "원본을 열 수 없습니다. 파일이 프로젝트 폴더에 있는지 확인해 주세요.",
        );
      }
    } catch (err) {
      setOriginalOpenError(err instanceof Error ? err.message : "원본을 여는 중 오류가 발생했습니다.");
    }
  }, [selectedMaterial]);

  // === 자료 관리 상태 ===
  const [projectFolder, setProjectFolder] = useState<string>("");
  const [materials, setMaterials] = useState<MaterialRecord[]>([]);
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [isIndexing, setIsIndexing] = useState(false);
  const [indexProgress, setIndexProgress] = useState<IndexProgress | null>(null);
  const [stats, setStats] = useState<KmsStats | null>(null);

  /** Electron·브라우저 어댑터 공통: `eaArchive` 브리지 존재 여부 (`!!eaArchive`만으로는 Electron 구분 불가) */
  const hasArchiveBridge = !!window.eaArchive;

  // === 초기 로드 ===
  useEffect(() => {
    if (!hasArchiveBridge) return;
    window.eaArchive!.getProjectFolder().then(setProjectFolder);
    loadMaterials();
    loadStats();
  }, [hasArchiveBridge]);

  // === 인덱싱 진행 리스너 ===
  useEffect(() => {
    if (!hasArchiveBridge) return;
    const unsubscribe = window.eaArchive!.onIndexProgress((data) => {
      setIndexProgress(data);
      if (data.done) {
        setIsIndexing(false);
        loadMaterials();
        loadStats();
      }
    });
    return unsubscribe;
  }, [hasArchiveBridge]);

  const loadMaterials = useCallback(async () => {
    if (!window.eaArchive) return;
    const list = await window.eaArchive.getMaterials();
    setMaterials(list);
  }, []);

  const loadStats = useCallback(async () => {
    if (!window.eaArchive) return;
    const s = await window.eaArchive.getStats();
    setStats(s);
  }, []);

  // === 폴더 열기 (Electron: 탐색기 / 브라우저: 폴더 선택) ===
  const handleOpenFolder = useCallback(async () => {
    if (!window.eaArchive) return;
    try {
      const opened = await window.eaArchive.openProjectFolder();
      const ok = isArchiveOpenOk(opened);
      if (ok) {
        const folder = await window.eaArchive.getProjectFolder();
        setProjectFolder(folder);
        loadMaterials();
        loadStats();
      } else {
        const msg = archiveOpenErrorMessage(opened);
        if (msg) window.alert(msg);
      }
    } catch (e) {
      window.alert(e instanceof Error ? e.message : "폴더를 열 수 없습니다.");
    }
  }, [loadMaterials, loadStats]);

  /** 경로 표시 줄 클릭 — Electron에서는 탐색기만 열고, 브라우저에서는 안내(피커로 루트가 바뀌지 않게) */
  const handleProjectFolderPathClick = useCallback(async () => {
    const api = window.eaArchive;
    if (!api) return;
    const electron = typeof window.eaPlatform !== "undefined";
    if (electron) {
      try {
        const opened = await api.openProjectFolder();
        if (!isArchiveOpenOk(opened)) {
          const msg =
            archiveOpenErrorMessage(opened) ?? "프로젝트 폴더를 탐색기에서 열 수 없습니다.";
          window.alert(msg);
        }
      } catch (e) {
        window.alert(e instanceof Error ? e.message : "폴더를 열 수 없습니다.");
      }
    } else {
      window.alert(
        "브라우저 모드에서는 이 경로를 시스템 탐색기에서 바로 열 수 없습니다. 원본 보기는 인덱싱할 때 선택한 폴더와 같은 이 탭에서만 동작합니다.",
      );
    }
  }, []);

  // === 파일 추가 ===
  const handlePickFiles = useCallback(async () => {
    if (!window.eaArchive?.indexPickedFiles) return;
    setIsIndexing(true);
    setIndexProgress(null);
    try {
      const result = await window.eaArchive.indexPickedFiles();
      if (result.total > 0) {
        loadMaterials();
        loadStats();
      }
    } finally {
      setIsIndexing(false);
    }
  }, [loadMaterials, loadStats]);

  // === 폴더 스캔 ===
  const handleScan = useCallback(async () => {
    if (!window.eaArchive) return;
    setIsScanning(true);
    try {
      const result = await window.eaArchive.scanFolder(projectFolder || undefined);
      setScanResult(result);
    } finally {
      setIsScanning(false);
    }
  }, [projectFolder]);

  // === 전체 인덱싱 ===
  const handleIndexAll = useCallback(async () => {
    if (!window.eaArchive) return;
    setIsIndexing(true);
    setIndexProgress(null);
    await window.eaArchive.indexAllNew(projectFolder || undefined);
  }, [projectFolder]);

  // === 자료 삭제 ===
  const handleDelete = useCallback(async (id: string) => {
    if (!window.eaArchive) return;
    await window.eaArchive.deleteMaterial(id);
    loadMaterials();
    loadStats();
    if (selectedMaterial?.id === id) setSelectedMaterial(null);
  }, [selectedMaterial, loadMaterials, loadStats]);



  // === 검색 실행 ===
  // [변경 2026-04-05] 패싯 필터 + 키워드 검색 통합
  const handleSearch = useCallback(async () => {
    if (!searchQuery.trim() && Object.keys(activeFilters).length === 0) {
      setResultState("no-results");
      return;
    }
    setSearchLoading(true);
    setResultState("idle");

    try {
      if (window.eaArchive) {
        // [수정 2026-04-05] filters 파라미터 추가 (패싯 검색)
        const searchFn = window.eaArchive.searchMaterials as (
          query: string | undefined,
          filters?: Record<string, string>
        ) => Promise<MaterialRecord[]>;
        const results = await searchFn(
          searchQuery.trim() || undefined,
          Object.keys(activeFilters).length > 0 ? activeFilters : undefined
        );
        setSearchResults(results);
        setResultState(results.length > 0 ? "has-results" : "no-results");
      } else {
        // 데모 모드
        await new Promise((r) => setTimeout(r, 500));
        setResultState((searchQuery.trim() || Object.keys(activeFilters).length > 0) ? "has-results" : "no-results");
      }
    } catch (err) {
      console.error("[search] 검색 실패:", err);
      setResultState("no-results");
    } finally {
      setSearchLoading(false);
    }
  }, [searchQuery, activeFilters]);

  const embeddingLabel =
    provider === "gpt"
      ? "text-embedding-3-small"
      : provider === "gemini"
        ? "text-embedding-004"
        : undefined;

  // ═══════════════════════════════════
  //  네비게이션
  // ═══════════════════════════════════
  const navigation = (
    <div className={styles.navInner}>
      <h1 className={styles.brand}>전시 자료 아카이브</h1>
      <p className={styles.brandSub}>로컬 저장 · 외부 LLM 검색</p>
      <nav className={styles.navBtns} aria-label="섹션">
        <button
          type="button"
          className={[styles.navBtn, page === "materials" && styles.navBtnActive].filter(Boolean).join(" ")}
          onClick={() => setPage("materials")}
        >
          자료
        </button>
        <button
          type="button"
          className={[styles.navBtn, page === "search" && styles.navBtnActive].filter(Boolean).join(" ")}
          onClick={() => setPage("search")}
        >
          검색
        </button>
        <button
          type="button"
          className={[styles.navBtn, page === "settings" && styles.navBtnActive].filter(Boolean).join(" ")}
          onClick={() => setPage("settings")}
        >
          설정
        </button>
      </nav>

      {/* KMS 통계 */}
      {stats && (
        <div className={styles.kmsStats}>
          <p className={styles.statLine}>인덱싱: {stats.indexed}/{stats.total} 건</p>
          {Object.entries(stats.byType).map(([type, count]) => (
            <p key={type} className={styles.statLine}>{TYPE_LABELS[type] || type}: {count}</p>
          ))}
          {/* [신규 2026-04-05] Top 태그 */}
          {stats.topTags && stats.topTags.length > 0 && (
            <>
              <p className={styles.statLine} style={{ marginTop: 8, fontWeight: "bold" }}>인기 태그</p>
              {stats.topTags.slice(0, 5).map(({ tag, count }) => (
                <p key={tag} className={styles.statLine}>{tag}: {count}</p>
              ))}
            </>
          )}
          {/* [신규 2026-04-05] Top 이벤트 */}
          {stats.byEvent && stats.byEvent.length > 0 && (
            <>
              <p className={styles.statLine} style={{ marginTop: 8, fontWeight: "bold" }}>행사</p>
              {stats.byEvent.slice(0, 3).map(({ event, count }) => (
                <p key={event} className={styles.statLine}>{event}: {count}</p>
              ))}
            </>
          )}
        </div>
      )}

      <div className={styles.navFooter}>
        <StatusBadge variant={apiKey ? "connected" : "not-connected"} />
      </div>
    </div>
  );

  // ═══════════════════════════════════
  //  자료 메인
  // ═══════════════════════════════════
  const materialsMain = (
    <div className={styles.stack}>
      <header className={styles.pageHead}>
        <h2 className={styles.pageTitle}>자료 목록</h2>
        <p className={styles.pageDesc}>프로젝트 폴더의 이미지·PDF를 스캔하고 인덱싱합니다.</p>
      </header>

      {/* 폴더 관리 바 */}
      <div className={styles.folderBar}>
        <div className={styles.folderInfo}>
          <span className={styles.folderLabel}>프로젝트 폴더</span>
          <span
            className={[styles.folderPath, styles.folderPathClickable].join(" ")}
            role="button"
            tabIndex={0}
            title="클릭: Electron에서는 탐색기에서 폴더 열기"
            onClick={() => void handleProjectFolderPathClick()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                void handleProjectFolderPathClick();
              }
            }}
          >
            {projectFolder || "Desktop/전시자료"}
          </span>
        </div>
        <div className={styles.folderActions}>
          <button type="button" className={styles.actionBtn} onClick={handleOpenFolder} title="폴더 열기">
            폴더 열기
          </button>
          <button
            type="button"
            className={styles.actionBtn}
            onClick={handlePickFiles}
            disabled={isScanning || isIndexing}
            title="개별 파일 선택하여 OCR/인덱싱"
          >
            {isIndexing && !scanResult ? "처리 중..." : "파일 추가"}
          </button>
          <button
            type="button"
            className={styles.actionBtnPrimary}
            onClick={handleScan}
            disabled={isScanning || isIndexing}
          >
            {isScanning ? "스캔 중..." : "폴더 스캔"}
          </button>
        </div>
      </div>

      {/* 스캔 결과 */}
      {scanResult && (
        <div className={styles.scanResult}>
          <div className={styles.scanStats}>
            <span>전체 파일: <strong>{scanResult.totalCount}</strong></span>
            <span>신규: <strong>{scanResult.newCount}</strong></span>
            <span>기존: <strong>{scanResult.existingCount}</strong></span>
          </div>
          {scanResult.newCount > 0 && (
            <button
              type="button"
              className={styles.actionBtnPrimary}
              onClick={handleIndexAll}
              disabled={isIndexing}
            >
              {isIndexing ? "인덱싱 중..." : `신규 ${scanResult.newCount}건 인덱싱`}
            </button>
          )}
          {scanResult.newCount === 0 && (
            <p className={styles.scanNote}>모든 파일이 이미 인덱싱되어 있습니다.</p>
          )}
        </div>
      )}

      {/* 인덱싱 진행 */}
      {isIndexing && indexProgress && (
        <ProcessingProgress
          progress={indexProgress.total > 0 ? indexProgress.current / indexProgress.total : 0}
          currentFileName={indexProgress.fileName}
          remainingCount={indexProgress.total - indexProgress.current}
          costHint="이미지 OCR 및 PDF 텍스트 추출 중..."
          onStop={() => setIsIndexing(false)}
        />
      )}

      {/* 인덱싱된 자료 목록 */}
      {materials.length > 0 ? (
        <div className={styles.listCard}>
          {materials.map((m) => (
            <MaterialListItem
              key={m.id}
              title={m.fileName}
              materialType={(m.materialType as MaterialType) || "pdf"}
              eventName={m.category}
              companyName={formatFileSize(m.fileSize)}
              createdAtLabel={m.createdAt.slice(0, 10)}
              ocrOk={m.ocrDone}
              embedded={!!m.extractedText}
              onOpen={() => setSelectedMaterial(m)}
              onViewOriginal={() => handleOpenOriginal(m.filePath)}
              onEdit={() => handleDelete(m.id)}
            />
          ))}
        </div>
      ) : (
        <EmptyState variant="no-materials" />
      )}
    </div>
  );

  // ═══════════════════════════════════
  //  검색 메인
  // ═══════════════════════════════════
  const searchMain = (
    <div className={styles.stack}>
      <header className={styles.pageHead}>
        <h2 className={styles.pageTitle}>검색</h2>
        <p className={styles.pageDesc}>인덱싱된 자료에서 키워드로 검색합니다.</p>
      </header>
      <SearchBar
        value={searchQuery}
        onChange={setSearchQuery}
        onSearch={handleSearch}
        onFilterClick={() => undefined}
        loading={searchLoading}
        resultState={resultState}
        provider={provider}
        searchMode={searchMode}
      />
      {/* [신규 2026-04-05] 패싯 필터 UI */}
      <div className={styles.filterRow} aria-label="필터">
        {/* 유형 필터 */}
        {Object.entries(stats?.byType || {}).map(([type, count]) => (
          <FilterChip
            key={type}
            label={`${TYPE_LABELS[type] || type}: ${count}`}
            selected={activeFilters.materialType === type}
            onClick={() => setActiveFilters((prev) =>
              prev.materialType === type
                ? { ...prev, materialType: undefined }
                : { ...prev, materialType: type }
            )}
          />
        ))}
        {/* Top 태그 필터 */}
        {(stats?.topTags || []).slice(0, 5).map(({ tag, count }) => (
          <FilterChip
            key={tag}
            label={`#${tag}: ${count}`}
            selected={activeFilters.tag === tag}
            onClick={() => setActiveFilters((prev) =>
              prev.tag === tag ? { ...prev, tag: undefined } : { ...prev, tag }
            )}
          />
        ))}
        {/* 필터 초기화 */}
        {Object.keys(activeFilters).length > 0 && (
          <FilterChip label="필터 초기화" onClick={() => setActiveFilters({})} />
        )}
      </div>
      {resultState === "has-results" && searchResults.length > 0 && (
        <div className={styles.results}>
          {searchResults.map((m) => (
            <SearchResultCard
              key={m.id}
              title={m.fileName}
              summary={(m.extractedText || "").slice(0, 120) + (m.extractedText && m.extractedText.length > 120 ? "..." : "")}
              materialType={(m.materialType as MaterialType) || "pdf"}
              companyName={(m as any).companyNames?.[0] || m.category}
              eventName={(m as any).eventNames?.[0] || TYPE_LABELS[m.materialType] || m.materialType}
              createdAtLabel={m.createdAt?.slice(0, 10) || ""}
              relevanceScore={m.relevanceScore ?? 0}
              onViewSource={() => setSelectedMaterial(m)}
              onViewOriginal={() => handleOpenOriginal(m.filePath)}
            />
          ))}
        </div>
      )}
      {resultState === "has-results" && searchResults.length === 0 && (
        <div className={styles.results}>
          <SearchResultCard
            title="스마트팩토리 MES 연동 사례"
            summary="생산 라인 실시간 수집과 알람 연동에 대한 요약입니다."
            materialType="pdf"
            companyName="테크코리아"
            eventName="2026 스마트팩토리 엑스포"
            createdAtLabel="2026-04-02"
            relevanceScore={0.87}
            onViewSource={() => setSelectedMaterial(null)}
          />
        </div>
      )}
      {resultState === "no-results" && <EmptyState variant="no-results" />}
    </div>
  );

  // ═══════════════════════════════════
  //  설정 메인
  // ═══════════════════════════════════
  const settingsMain = (
    <div className={styles.stack}>
      <header className={styles.pageHead}>
        <h2 className={styles.pageTitle}>API 설정</h2>
        <p className={styles.pageDesc}>공급자·키·모델은 로컬 DB에 저장됩니다.</p>
      </header>
      <ApiSettingsForm
        provider={provider}
        onProviderChange={handleProviderChange}
        providerKeys={providerKeys}
        apiKey={apiKey}
        onApiKeyChange={handleApiKeyChange}
        providerConnectionStates={providerConnStates}
        onTestConnection={testConnection}
        chatModel={chatModel}
        embeddingModelLabel={embeddingLabel}
        searchMode={searchMode}
      />
    </div>
  );

  const main =
    page === "materials" ? materialsMain : page === "search" ? searchMain : settingsMain;

  // ═══════════════════════════════════
  //  상세 패널
  // ═══════════════════════════════════
  const detail = selectedMaterial ? (
    <div className={styles.detailContainer}>
      <div className={styles.detailTabs}>
        <button
          type="button"
          className={[styles.detailTab, detailView === "markdown" && styles.detailTabActive].filter(Boolean).join(" ")}
          onClick={handleGenerateAiMarkdown}
          disabled={isRefining}
        >
          {isRefining ? "AI 마크다운 생성 중..." : "AI 마크다운"}
        </button>
        <button
          type="button"
          className={[styles.detailTab, detailView === "source" && styles.detailTabActive].filter(Boolean).join(" ")}
          onClick={() => setDetailView("source")}
        >
          원본 보기
        </button>
      </div>
      {originalOpenError ? (
        <p className={styles.refineError} role="alert">
          {originalOpenError}
        </p>
      ) : null}
      {detailView === "source" ? (
        <SourceCitationPanel
          sourceFile={selectedMaterial.relativePath || selectedMaterial.filePath}
          materialType={(selectedMaterial.materialType as MaterialType) || "pdf"}
          eventIdLabel={selectedMaterial.category || "—"}
          companyIdLabel={formatFileSize(selectedMaterial.fileSize)}
          createdAtLabel={selectedMaterial.createdAt?.slice(0, 16).replace("T", " ") || "—"}
          tags={selectedMaterial.tags || []}
          extractedText={selectedMaterial.extractedText || "(추출된 텍스트 없음)"}
          searchMode={searchMode}
        />
      ) : (
        <div className={styles.refinedView}>
          {isRefining && <p className={styles.refiningStatus}>Vision API로 이미지를 분석하고 있습니다...</p>}
          {refineError && <p className={styles.refineError}>{refineError}</p>}
          {!isRefining && !refineError && aiMarkdown && (
            <>
              <div className={styles.saveBar}>
                <span className={styles.savedIndicator}>
                  {savedMdId ? (
                    <span className={styles.savedBadge}>💾 저장됨 ({savedMdId})</span>
                  ) : (
                    <button
                      type="button"
                      className={styles.saveBtn}
                      onClick={handleOpenSaveModal}
                    >
                      💾 저장하기
                    </button>
                  )}
                </span>
              </div>
              <MarkdownViewer markdown={aiMarkdown} />
            </>
          )}
          {!isRefining && !refineError && !aiMarkdown && !apiKey && (
            <p className={styles.refineError}>설정에서 API Key를 먼저 입력해 주세요.</p>
          )}
        </div>
      )}
    </div>
  ) : (
    <div className={styles.detailPlaceholder}>
      <p className={styles.detailMuted}>목록 또는 검색 결과에서 항목을 선택하면 출처가 표시됩니다.</p>
    </div>
  );

  // ── 저장 모달 (2026-04-05) ──
  const saveModal = showSaveModal && aiMarkdown ? (
    <SaveMarkdownModal
      aiMarkdown={aiMarkdown}
      originalMaterialId={selectedMaterial?.id}
      originalFileName={selectedMaterial?.fileName}
      provider={provider}
      apiKey={apiKey}
      category={recommendedCategory}
      onCategoryChange={setRecommendedCategory}
      onSave={handleSaveMarkdown}
      onDiscard={handleDiscardMarkdown}
      onClose={() => setShowSaveModal(false)}
    />
  ) : null;

  return (
    <>
      <AppShell navigation={navigation} main={main} detail={detail} />
      {saveModal}
    </>
  );
}
