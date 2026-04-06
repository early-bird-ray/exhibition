# 전시 자료 아카이브 (Exhibition Archive)

> 박람회/전시회에서 수집한 명함, 브로슈어, PDF, 메모를 OCR → AI 마크다운으로 자동 정리하는 로컬 데스크톱 앱

## 🎯 주요 변경 (2026-04-05 개선판)

### 비용 절감: $63/월 → $0.45/월 (99.3% 절감)

| 구성 요소 | 기존 | 개선 후 |
|-----------|------|---------|
| 이미지 → 텍스트 | GPT-4o Vision API ($0.021/이미지) | Tesseract.js (무료, 로컬) |
| 텍스트 → 마크다운 | GPT-4o-mini | 동일 (이미지→Tesseract→LLM 파이프라인) |
| **월 비용 (100회/일)** | **$63/월** | **$0.45/월** |

### 신규 기능

- **Entity 자동 추출**: eventName, companyName, boothNumber, email, phone 자동 인식
- **자동 태그**: AI/IT/반도체/의료/제조 등 키워드 기반 자동 태그
- **패싯 검색**: 유형/태그/이벤트별 필터링
- **Folder Watcher**: 폴더 감시 → 새 파일 자동 감지 → 인덱싱 트리거
- **Markdown 내보내기**: 일괄 Export 기능

---

## 🚀 시작하기

### 1. 빌드 (이미 빌드됨)

```bash
cd exhibition-archive
npm install
npm run build
```

### 2. 실행

```bash
# 개발 모드
npm run dev

# Electron 실행
npm run dev:electron

# 프로덕션 빌드 후 실행
npm run electron:preview
```

### 3. 사용법

1. 앱 실행 → `폴더 열기` → 전시 자료 폴더 선택
2. `폴더 스캔` → 새 파일 감지
3. `인덱싱` → Tesseract OCR로 텍스트 추출 + Entity 추출
4. 자료 클릭 → `AI 마크다운` 탭 → GPT-4o-mini로 구조화 Markdown 생성

### 4. Folder Watcher (자동 감지)

```
설정 → API Key 입력 → Watcher Start
→ 폴더에 새 이미지/PDF 복사 시 자동 인덱싱
```

### 5. API 키 자동 저장 (.env — 2026-04-05)

```
API 키 입력 → 자동으로 .env 파일 저장 (앱 데이터 폴더)
→ 앱 재시작 시 자동 로드 (재입력 불필요)
→ 공급자 전환 → 각 공급자별 키 자동 전환 저장
```

저장 위치: `%APPDATA%/exhibition-archive/.env`

---

## 📁 프로젝트 구조

```
electron/
  main.cjs          — Electron 메인 프로세스 + IPC 핸들러
  preload.cjs       — Renderer ↔ Main 브릿지
  indexer.cjs       — 파일 스캔 + OCR (Tesseract/pdfjs)
  entityExtractor.cjs — event/company/booth 자동 추출
  autoTagger.cjs    — 키워드 기반 자동 태그
  db.cjs            — JSON 기반 인덱스 저장소
  watcher.cjs       — 폴더 감시 (fs.watch)
  exporter.cjs      — Markdown 내보내기

src/
  App.tsx           — 메인 React 앱
  components/       — UI 컴포넌트
  lib/
    llmTextRefiner.ts — LLM 텍스트 → 마크다운 변환

dist/               — 빌드 출력 (프로덕션)
```

---

## 🔧 API 설정

### 무료 사용 (추천)

- **OCR**: Tesseract.js (로컬, kor+eng) ✅ 무료
- **마크다운 변환**: GPT-4o-mini 또는 Gemini Flash
  - Gemini Flash:每月 1.5M 토큰 무료
  - GPT-4o-mini: $0.00015/1K 토큰 (매우 저렴)

### 유료 Vision API (기존 — 비추천)

현재 Vision API 코드는 유지되어 있지만 **사용하지 않음**:
```typescript
// llmVisionExtractor.ts — 레거시 (호환용)
export async function extractVision(options: VisionExtractOptions)
```

---

## 📊 태그 체계

| 태그 접두어 | 의미 | 예시 |
|------------|------|------|
| `booth:XXX` | 부스 번호 | `booth:A-12` |
| `tech:AI` | 기술 키워드 | `tech:GPT`, `tech:반도체` |
| `category:AI_IT` | 카테고리 | `category:semiconductor` |
| `has:email` | 연락처 있음 | `has:phone` |
| `lang:ko` | 언어 | `lang:en`, `lang:mixed` |

---

## 🏗️ 빌드 & 배포

### Windows .exe 생성

```bash
npm run build
npm run electron:preview
```

### 배포용 파일

```
dist/
  index.html
  assets/
    index-*.js    (번들)
    index-*.css
    pdf.worker-*.js
```

---

## 📝 변경 로그 (2026-04-05)

### Phase 1 — Vision API 제거
- `handleGenerateAiMarkdown`: 이미지 → Vision API 대신 `extractedText` → `refineText()`
- `llmTextRefiner.ts`: 시스템 프롬프트 전시 자료 특화

### Phase 2 — 인덱싱 체계 강화
- `electron/entityExtractor.cjs`: booth, event, company, email, phone 자동 추출
- `electron/autoTagger.cjs`: 40+ 키워드 사전 기반 자동 태그
- `electron/indexer.cjs`: entityExtractor + autoTagger 통합
- `electron/db.cjs`: 패싯 검색 (`searchMaterials(query, filters)`)

### Phase 3 — UI 개선
- 패싯 필터 UI (유형별, 태그별)
- KMS 통계 확장 (topTags, byEvent)
- `SearchResultCard`: eventNames, companyNames 연결

### Phase 4 — 워크플로우 자동화
- `electron/watcher.cjs`: FolderWatcher 클래스 (fs.watch 기반)
- `electron/exporter.cjs`: Markdown 일괄 내보내기
- IPC 핸들러 추가: `watcher-start/stop`, `export-materials`, `reindex-all-entities`

### Phase 5 — API 키 영속화 (.env)
- `.env` 파일 읽기/쓰기: `readEnvFile()`, `writeEnvFile()`
- IPC 핸들러: `get-api-key`, `set-api-key`, `get-all-api-keys`
- `App.tsx`: 시작 시 `.env`에서 API 키 자동 로드, 입력 시 자동 저장
- `global.d.ts`: Window 타입 확장

---

## 📄 라이선스

MIT — 당근대장님 개인 프로젝트
