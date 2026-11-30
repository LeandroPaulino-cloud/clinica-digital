import { svelte } from "@sveltejs/vite-plugin-svelte";
import type { Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";

// GitHub Pages publica em https://<usuario>.github.io/<repositorio>/ — o deploy passa BASE_PATH.
const base = process.env.BASE_PATH ?? "/clinica-digital/";

// LGPD: o navegador só deixa o app falar com o PRÓPRIO site. Qualquer tentativa de enviar dados
// para outro endereço (CDN, analytics, API) é bloqueada. 'wasm-unsafe-eval' é exigido pelo motor do OCR.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self'",
  "connect-src 'self'",
  "img-src 'self' data: blob:",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join("; ");

function politicaDeSeguranca(): Plugin {
  return {
    name: "clinica-csp",
    apply: "build", // no modo desenvolvimento o Vite precisa de conexões extras (recarga automática)
    transformIndexHtml: (html) =>
      html.replace("<!--CSP-->", `<meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
  };
}

export default defineConfig({
  base,
  define: { __VERSAO__: JSON.stringify(process.env.npm_package_version ?? "dev") },
  plugins: [
    politicaDeSeguranca(),
    svelte(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: false, // registrado em src/plataforma/atualizacao.ts
      includeAssets: ["icones/favicon.ico"],
      manifest: {
        name: "Clínica Digital",
        short_name: "Clínica Digital",
        description: "Extratos bancários e notas fiscais em planilhas, por empresa e por mês.",
        lang: "pt-BR",
        dir: "ltr",
        start_url: base,
        scope: base,
        display: "standalone",
        background_color: "#FFFFFF",
        theme_color: "#0B4A85",
        icons: [
          { src: "icones/icone-192.png", sizes: "192x192", type: "image/png" },
          { src: "icones/icone-512.png", sizes: "512x512", type: "image/png" },
          { src: "icones/icone-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        // Tudo o que o app precisa fica no cache na primeira visita (funciona sem internet depois),
        // inclusive o motor do OCR, o modelo de português e o leitor de PDF.
        globPatterns: ["**/*.{js,css,html,png,svg,ico,webmanifest}", "ocr/worker.min.js",
          "ocr/tesseract-core-relaxedsimd-lstm.wasm.js", "ocr/por.traineddata.gz", "pdf/wasm/*.wasm",
          // leitor OCRia-nano-1: o motor (wasm) e o modelo de letras latinas
          "assets/liteparse_wasm_bg-*.wasm", "ocria/*.onnx", "ocria/*.json"],
        globIgnores: ["ocr/tesseract-core-simd-lstm.wasm.js", "ocr/tesseract-core-lstm.wasm.js",
          "pdf/wasm/*_nowasm_fallback.js"],
        maximumFileSizeToCacheInBytes: 24 * 1024 * 1024, // o motor do OCRia tem ~22 MB
        // Reservas (variantes do motor do OCR, decodificadores sem wasm e fontes padrão do PDF):
        // só entram no cache se algum dia forem usadas.
        runtimeCaching: [{
          urlPattern: /\/ocr\/.*\.wasm\.js$/,
          handler: "CacheFirst",
          options: { cacheName: "ocr-reserva" },
        }, {
          urlPattern: /\/pdf\/(fontes\/|wasm\/.*_nowasm_fallback\.js$)/,
          handler: "CacheFirst",
          options: { cacheName: "pdf-reserva" },
        }],
        navigateFallback: "index.html",
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
      },
    }),
  ],
  worker: { format: "es" },
  build: {
    target: "es2022",
    sourcemap: false,
    chunkSizeWarningLimit: 1000, // o ExcelJS é grande, mas só carrega quando a primeira planilha é gerada
  },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    setupFiles: ["tests/preparar.ts"],
  },
});
