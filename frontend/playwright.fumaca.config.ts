import { defineConfig, devices } from "@playwright/test";

// #1194: build de produção do front (sem o mock) contra o servidor de verdade. Sobe por `npm run fumaca` (fumaca/rodar.mjs), nunca direto.
const porta = process.env.FUMACA_PORTA ?? "5188";

export default defineConfig({
  testDir: "./fumaca",
  testMatch: "*.fumaca.ts",
  outputDir: "./.fumaca/resultados",
  forbidOnly: !!process.env.CI,
  workers: 1,
  retries: 0, // repetir esconderia a falha que ela procura
  timeout: 180_000,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    ...devices["Desktop Chrome"],
    channel: process.env.FUMACA_CANAL,
    baseURL: `http://localhost:${porta}`,
    reducedMotion: "reduce",
    trace: "retain-on-failure",
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
  },
  webServer: { command: `node node_modules/vite/bin/vite.js preview --outDir .fumaca/dist --port ${porta} --strictPort`, url: `http://localhost:${porta}` },
});
