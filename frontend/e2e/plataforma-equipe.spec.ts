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

// RF-PNL-11 (RNF-56): o Dono abre Equipe pelo menu, dentro da moldura, convida e desativa.
test("@critical plataforma: Equipe abre na moldura; o Dono convida e desativa", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  const menu = page.getByRole("navigation", { name: "Menu Principal" });
  await menu.getByRole("link", { name: "Equipe" }).click();
  await expect(page).toHaveURL(/\/plataforma\/equipe$/);
  await expect(page.getByRole("heading", { name: "Plataforma › Equipe", level: 1 })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Equipe" })).toHaveAttribute("aria-current", "page");

  await page.getByRole("button", { name: "Convidar" }).click();
  await page.getByLabel(/^Nome/).fill("Bia Teste");
  await page.getByLabel(/^E-mail/).fill("bia@exemplo.com");
  await page.getByRole("button", { name: "Enviar convite" }).click();
  await expect(page.getByText("Convite enviado.")).toBeVisible();
  const row = page.getByRole("row").filter({ hasText: "bia@exemplo.com" });
  await expect(row).toContainText("Suporte");

  await page.getByRole("button", { name: "Ações de Bia Teste" }).click();
  await page.getByRole("menuitem", { name: "Desativar" }).click();
  await page.getByRole("button", { name: "Sim, Desativar" }).click();
  await expect(page.getByText("Acesso desativado.")).toBeVisible();
  await expect(row).toHaveCount(0);
});

for (const scheme of ["light", "dark"] as const) {
  test(`@critical plataforma: Equipe a 360 px sem rolagem lateral e sem violações no axe (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 360, height: 740 });
    await login(page);
    await open(page, "/plataforma/equipe");
    await expect(page.getByRole("heading", { name: "Plataforma › Equipe", level: 1 })).toBeVisible();
    await expect(page.getByText("carla@exemplo.com")).toBeVisible();
    expect(await violations(page)).toEqual([]);
    expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
    await page.getByRole("button", { name: "Convidar" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });
}
