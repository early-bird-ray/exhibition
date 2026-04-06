# Exhibition Archive Project

## Overview
전시 자료 아카이브 — 전시회에서 수집한 명함, 브로슈어, 메모, PDF를 로컬에 저장하고 외부 LLM(GPT, Gemini, Claude) API로 검색하는 시스템.

## Architecture
- **exhibition-archive/**: Electron + Vite + React 18 + TypeScript 메인 앱
- **ui/**: 순수 React UI 컴포넌트 라이브러리/프리뷰

## Tech Stack
- React 18, TypeScript 5.6, Vite 6, Electron 35
- CSS Modules (*.module.css)
- No state management library (useState/useMemo)
- No backend server yet — frontend-only with external LLM APIs

## Project Structure
```
exhibition-archive/
├── src/
│   ├── App.tsx              # 3-page SPA (materials/search/settings)
│   ├── components/          # Reusable UI components
│   ├── features/            # Feature modules (companies/events/materials/search/settings)
│   ├── hooks/               # Custom React hooks
│   ├── lib/                 # Utilities
│   ├── pages/               # Page layouts
│   ├── styles/              # Global CSS
│   └── types.ts             # Shared types (LlmProvider, MaterialType, etc.)
├── electron/                # Electron main process + preload
├── vite.config.ts           # Dev server port 5173, open: true
└── package.json
```

## Conventions
- 컴포넌트: PascalCase 폴더 + 동명 .tsx 파일 (e.g., `SearchBar/SearchBar.tsx`)
- 스타일: 컴포넌트별 CSS Module (e.g., `SearchBar.module.css`)
- 타입: `types.ts`에 공유 타입, 컴포넌트 Props는 컴포넌트 파일 내 정의
- LLM Providers: `gpt` | `gemini` | `claude`
- Search Modes: `vector` (GPT/Gemini) | `fts` (Claude)

## Dev Commands
```bash
npm run dev              # Vite dev server (port 5173, auto-open browser)
npm run dev:electron     # Vite + Electron
npm run build            # TypeScript + Vite production build
npm run preview          # Preview production build
```

## Multi-Agent Orchestration
이 프로젝트는 `.claude/agents/` 디렉토리의 에이전트 설정과 `.claude/commands/`의 스킬 명령을 통해 멀티 에이전트 오케스트레이션으로 개발됩니다.

### Teams
- **Frontend Team**: UI 컴포넌트 개발, 페이지 레이아웃, 상태 관리
- **Backend Team**: Electron IPC, 파일 시스템, 로컬 DB, API 연동
- **QA Team**: 타입 체크, 빌드 검증, 접근성 검사
- **Design Team**: CSS 스타일링, 반응형, UX 패턴

### Orchestrator Rules
1. 작업을 받으면 먼저 영향 범위를 분석하고 관련 팀에 분배
2. 컴포넌트 변경 시 ui/ 프로젝트와의 동기화 확인
3. 타입 변경 시 모든 의존 파일의 호환성 검증
4. 기능 완료 후 반드시 `tsc --noEmit` 타입 체크 수행
