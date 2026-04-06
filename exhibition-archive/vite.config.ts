import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.ico"],
      workbox: {
        // tesseract traineddata, pdfjs worker 등 큰 파일 캐싱 허용
        maximumFileSizeToCacheInBytes: 20 * 1024 * 1024,
        globPatterns: ["**/*.{js,css,html,svg,png,ico,woff2}"],
      },
      manifest: {
        name: "전시 자료 아카이브",
        short_name: "전시 아카이브",
        description: "전시회에서 모은 명함·브로슈어·메모·PDF를 휴대폰에서 촬영·보관·검색",
        theme_color: "#2563eb",
        background_color: "#ffffff",
        display: "standalone",
        orientation: "portrait",
        start_url: "./",
        scope: "./",
        lang: "ko",
        icons: [
          {
            src: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 192 192'><rect width='192' height='192' rx='32' fill='%232563eb'/><text x='96' y='130' font-size='110' text-anchor='middle'>📁</text></svg>",
            sizes: "192x192",
            type: "image/svg+xml",
            purpose: "any maskable",
          },
          {
            src: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 512 512'><rect width='512' height='512' rx='80' fill='%232563eb'/><text x='256' y='350' font-size='300' text-anchor='middle'>📁</text></svg>",
            sizes: "512x512",
            type: "image/svg+xml",
            purpose: "any maskable",
          },
        ],
      },
    }),
  ],
  base: "/",
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    open: true,
    hmr: {
      overlay: false,
    },
    proxy: {
      // Anthropic API CORS 우회 — dev: vite proxy / prod: Vercel serverless function
      // 두 환경 모두 동일한 경로(/api/anthropic/...)를 사용
      "/api/anthropic": {
        target: "https://api.anthropic.com",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/anthropic/, ""),
      },
    },
  },
  optimizeDeps: {
    include: ["pdfjs-dist"],
  },
});
