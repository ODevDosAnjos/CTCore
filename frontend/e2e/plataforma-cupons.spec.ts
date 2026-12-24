import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const violations = async (page: Page) => {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations);
};
const open = (page: Page, path: string) => page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);

async function login(page: Page) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("plataforma@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.getByLabel("Código").fill("123456");
  await expect(page).toHaveURL(/\/plataforma$/);
}


// RF-PNL-12 (RNF-56): o Dono abre Cupons pelo menu, dentro da moldura, cria, edita e desativa.
test("@critical plataforma: Cupons abre na moldura; o Dono cria, edita e desativa", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  const menu = page.getByRole("navigation", { name: "Menu Principal" });
  await menu.getByRole("link", { name: "Cupons" }).click();
  await expect(page).toHaveURL(/\/plataforma\/cupons$/);
  await expect(page.getByRole("heading", { name: "Plataforma › Cupons", level: 1 })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Cupons" })).toHaveAttribute("aria-current", "page");
  await expect(page.locator("header").first()).toBeVisible();

  await page.getByRole("button", { name: "Novo cupom" }).click();
  await page.getByLabel(/^Código/).fill("BemVindo15");
  await page.getByLabel(/^Valor/).fill("15");
  await page.getByLabel(/^Número de ciclos/).fill("3");
  await page.getByRole("button", { name: "Criar" }).click();
  await expect(page.getByText("Cupom criado.")).toBeVisible();
  const row = page.getByRole("row").filter({ hasText: "BEMVINDO15" });
  await expect(row).toContainText("15%");
  await expect(row).toContainText("0 usos");

  await page.getByRole("button", { name: "Ações do cupom BEMVINDO15" }).click();
  await page.getByRole("menuitem", { name: "Editar" }).click();
  await page.getByLabel(/^Limite de usos/).fill("10");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(row).toContainText("0 de 10 usos");

  await page.getByRole("button", { name: "Ações do cupom BEMVINDO15" }).click();
  await page.getByRole("menuitem", { name: "Desativar" }).click();
  await page.getByRole("button", { name: "Sim, Desativar" }).click();
  await expect(page.getByText("Cupom desativado.")).toBeVisible();
  await expect(row).toContainText("Desativado");
});

for (const scheme of ["light", "dark"] as const) {
  test(`@critical plataforma: Cupons a 360 px sem rolagem lateral e sem violações no axe (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 360, height: 740 });
    await login(page);
    await open(page, "/plataforma/cupons");
    await expect(page.getByRole("heading", { name: "Plataforma › Cupons", level: 1 })).toBeVisible();
    await expect(page.getByText("BEMVINDO10")).toBeVisible();
    expect(await violations(page)).toEqual([]);
    expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
    await page.getByRole("button", { name: "Novo cupom" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });
}
