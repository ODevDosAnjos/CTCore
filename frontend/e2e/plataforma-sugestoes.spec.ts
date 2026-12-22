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

// RF-PNL-13 (RNF-56): a equipe abre Sugestões pelo menu, dentro da moldura, filtra pelo endereço e troca a situação na linha.
test("@critical plataforma: Sugestões abre na moldura, filtra pelo endereço e troca a situação", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  const menu = page.getByRole("navigation", { name: "Menu Principal" });
  await menu.getByRole("link", { name: "Sugestões" }).click();
  await expect(page).toHaveURL(/\/plataforma\/sugestoes$/);
  await expect(page.getByRole("heading", { name: "Plataforma › Sugestões", level: 1 })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Sugestões" })).toHaveAttribute("aria-current", "page");
  await expect(page.locator("header").first()).toBeVisible();
  await expect(page.getByText("Dojo Gama").first()).toBeVisible();

  const row = page.getByRole("row").filter({ hasText: "Cobrar a mensalidade por link" });
  await row.getByRole("combobox").selectOption("PLANNED");
  await expect(page.getByText("Situação atualizada.")).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: "Cobrar a mensalidade por link" }).getByRole("combobox")).toHaveValue("PLANNED");

  await open(page, "/plataforma/sugestoes?situacao=DONE");
  await expect(page.getByText("Exportar a frequência do mês em planilha.")).toBeVisible();
  await expect(page.getByText("Cobrar a mensalidade por link")).toHaveCount(0);
});

for (const scheme of ["light", "dark"] as const) {
  test(`@critical plataforma: Sugestões a 360 px sem rolagem lateral e sem violações no axe (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 360, height: 740 });
    await login(page);
    await open(page, "/plataforma/sugestoes");
    await expect(page.getByRole("heading", { name: "Plataforma › Sugestões", level: 1 })).toBeVisible();
    await expect(page.getByText("Dojo Gama").first()).toBeVisible();
    expect(await violations(page)).toEqual([]);
    expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
  });
}
