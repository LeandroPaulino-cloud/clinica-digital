// Testes de ponta a ponta no Microsoft Edge já instalado (nenhum navegador é baixado).
// Rodam sobre o build de produção (npm run build), servido pelo vite preview.
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  timeout: 120_000,
  workers: 1,
  reporter: [["list"]],
  use: {
    channel: "msedge",
    baseURL: "http://localhost:4174/clinica-digital/",
    locale: "pt-BR",
    viewport: { width: 1280, height: 900 },
  },
  webServer: {
    command: "npx vite preview --port 4174 --strictPort",
    url: "http://localhost:4174/clinica-digital/",
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
