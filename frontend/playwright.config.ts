import { defineConfig, devices } from "@playwright/test";
import { portaDoE2e } from "./playwright.porta";

// #932: porta própria da pasta (E2E_PORT, ou 5200-5299 derivada dela); no CI, 5173.
const porta = portaDoE2e(process.env, process.cwd());

// D5: Chromium contra `npm run dev` (MSW ligado); sem back-end.
export default defineConfig({
  testDir: "./e2e",
  forbidOnly: !!process.env.CI,
  // #519: os fluxos @critical longos (login, troca de vínculo, vários passos) levam 15 a 25 s com o servidor de desenvolvimento frio e a máquina carregada; 30 s estourava.
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: `http://localhost:${porta}`, reducedMotion: "reduce", trace: "retain-on-failure", locale: "pt-BR" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npm run dev -- --port ${porta} --strictPort`,
    url: `http://localhost:${porta}`,
    env: { VITE_MSW_CENARIOS: "false" },
    reuseExistingServer: !process.env.CI,
  },
});
