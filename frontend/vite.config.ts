/// <reference types="vitest/config" />
import { rm } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { siteDev, siteTokens } from "./vite.site.ts";

// #960: o service worker do MSW fica em public/ para o modo de desenvolvimento e os testes, mas não vai para o build publicado.
function semMockNoBuild(): Plugin {
  let outDir = "dist";
  return {
    name: "sem-mock-no-build",
    apply: "build",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    async closeBundle() {
      await rm(resolve(outDir, "mockServiceWorker.js"), { force: true });
    },
  };
}

export default defineConfig({
  plugins: [siteTokens(), react(), tailwindcss(), semMockNoBuild(), siteDev()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: { proxy: { "/api": process.env.API_PROXY ?? "http://localhost:8080" } },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    // Fora do CI, 3 por agente: quatro agentes nos 12 núcleos da máquina. Rodando sozinho, VITEST_MAX_WORKERS=6 acelera.
    // No CI, 75% dos núcleos (3 nos 4 do runner). Issue 407, medianas do test:cov no CI em 3 rodadas: 75% 480 s, 100% 543 s, 50% 613 s, 6 processos 721 s.
    maxWorkers: Number(process.env.VITEST_MAX_WORKERS) || (process.env.CI ? "75%" : 3),
    testTimeout: 20000, // jsdom com userEvent fica lento com a máquina carregada
    css: true,
    exclude: ["e2e/**", "node_modules/**"], // e2e é do Playwright (visual/*.visual.ts não casa com *.test.*)
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/**/*.test.*", "src/test/**", "src/main.tsx", "src/mocks/browser.ts"],
      // RNF-37: 80% de linhas no total; 100% nas pastas das regras de cobrança (billing e charges), pagamentos,
      // assinatura e inativação (billing, subscription e deactivation sem efeito até existirem arquivos nelas).
      thresholds: {
        lines: 80,
        "src/features/billing/**": { lines: 100 },
        "src/features/charges/**": { lines: 100 },
        "src/features/payments/**": { lines: 100 },
        "src/features/subscription/**": { lines: 100 },
        "src/features/deactivation/**": { lines: 100 },
      },
    },
  },
});
