import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { installWebArchiveAdapter } from "./lib/webArchiveAdapter";
import App from "./App";
import "./styles/global.css";

installWebArchiveAdapter();

// PWA Service Worker 등록 (vite-plugin-pwa autoUpdate 모드)
if ("serviceWorker" in navigator) {
  import("virtual:pwa-register").then(({ registerSW }) => {
    registerSW({ immediate: true });
  }).catch(() => {
    // dev 모드에서 가상 모듈이 없을 수 있음 — 무시
  });
}

// IndexedDB 영속 저장 요청 (사용자가 거부할 수 있음)
if (navigator.storage?.persist) {
  navigator.storage.persist().catch(() => {});
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
