import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const violations = async (page: Page) => {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations);
};
// A sessão simulada vive na memória da página: a navegação é pelo roteador, sem recarregar.
const open = (page: Page, path: string) => page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
const bothThemes = async (page: Page) => {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    expect(await violations(page)).toEqual([]);
  }
};

// RN-INA-01 e 12 (#1275): o Dono desliga o bloqueio, o Início passa a avisar das 2 mensalidades sem pagar, e ligar mostra quem será avisado.
test("@critical Bloqueio por atraso: desligar avisa no Início; ligar mostra quem é alcançado", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-21T12:00:00") });
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();

  await open(page, "/configuracoes/academia?aba=funcoes");
  const toggle = page.getByRole("switch", { name: "Bloqueio por Atraso" });
  await expect(toggle).toBeChecked();
  await toggle.click();
  const off = page.getByRole("dialog", { name: "Desligar Bloqueio por Atraso?" });
  await expect(off.getByText("3 alunos com 2 mensalidades sem pagar passam a aparecer no Precisa de Atenção.")).toBeVisible();
  await off.getByRole("button", { name: "Sim, desligar" }).click();
  await expect(off).toBeHidden();
  await expect(toggle).not.toBeChecked();

  await open(page, "/");
  await page.getByRole("button", { name: /Alunos com 2 mensalidades sem pagar/ }).click();
  await expect(page).toHaveURL(/\/cobrancas\/atrasados\?faixa=TWO_UNPAID$/);
  await expect(page.getByRole("button", { name: "Remover filtro 2 mensalidades sem pagar" })).toBeVisible();
  await expect(page.getByText(/Bloqueia em/)).toHaveCount(0);
  expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(360);
  await bothThemes(page);

  await open(page, "/configuracoes/academia?aba=funcoes");
  await toggle.click();
  const on = page.getByRole("dialog", { name: "Ligar Bloqueio por Atraso" });
  await expect(on.getByText("Eles recebem o aviso em 22/12/2026", { exact: false })).toBeVisible();
  expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(360);
  await bothThemes(page);
  await on.getByRole("button", { name: "Sim, ligar" }).click();
  await expect(on).toBeHidden();
  await expect(toggle).toBeChecked();
});
