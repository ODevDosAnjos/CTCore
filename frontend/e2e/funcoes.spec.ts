import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const violations = async (page: Page) => {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations);
};
// A sessão simulada vive na memória da página: a navegação é pelo roteador, sem recarregar.
const open = (page: Page, path: string) => page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);

// RF-ORG-11 (RN-ORG-18, #1274): o Dono desliga Contas a Pagar, o menu e o endereço deixam de abrir, e ligando de novo a mesma conta volta.
test("@critical Funções: desligar Contas a Pagar esconde menu e endereço; ligar traz tudo de volta", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-12-21T12:00:00") });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();

  await open(page, "/configuracoes/academia?aba=funcoes");
  const menu = page.getByRole("navigation", { name: "Menu Principal" });
  await expect(menu).toBeVisible(); // dentro da moldura
  const toggle = page.getByRole("switch", { name: "Contas a Pagar" });
  await expect(toggle).toBeChecked();
  await toggle.click();
  const dialog = page.getByRole("dialog", { name: "Desligar Contas a Pagar?" });
  await expect(dialog.getByText("Aluguel do tatame")).toBeVisible();
  await dialog.getByRole("button", { name: "Sim, desligar" }).click();
  await expect(dialog).toBeHidden();
  await expect(toggle).not.toBeChecked();

  await menu.getByRole("button", { name: "Financeiro" }).click();
  await expect(menu.getByRole("link", { name: "Cobranças" })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Contas a Pagar" })).toHaveCount(0);

  await open(page, "/contas-a-pagar");
  await expect(page.getByRole("heading", { name: "Função Desligada", level: 1 })).toBeVisible();
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    expect(await violations(page)).toEqual([]);
  }
  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(360);

  await page.getByRole("link", { name: "Abrir Funções" }).click();
  await expect(page).toHaveURL(/\/configuracoes\/academia\?aba=funcoes$/);
  await expect(toggle).not.toBeChecked();
  expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(360);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    expect(await violations(page)).toEqual([]);
  }
  await toggle.click();
  await expect(toggle).toBeChecked();

  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "/contas-a-pagar");
  await expect(page.getByRole("heading", { name: "Contas a Pagar", level: 1 })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "Aluguel do tatame" })).toBeVisible();
});
