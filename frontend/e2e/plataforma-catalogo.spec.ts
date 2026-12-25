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


// RF-PNL-05 (RNF-56): o Dono abre o Catálogo pelo menu, dentro da moldura, cria, edita a graduação, inclui e recusa pedido.
test("@critical plataforma: Catálogo abre na moldura; o Dono cria, edita a graduação, inclui e recusa", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  const menu = page.getByRole("navigation", { name: "Menu Principal" });
  await menu.getByRole("link", { name: "Catálogo" }).click();
  await expect(page).toHaveURL(/\/plataforma\/catalogo$/);
  await expect(page.getByRole("heading", { name: "Plataforma › Catálogo de modalidades", level: 1 })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Catálogo" })).toHaveAttribute("aria-current", "page");
  await expect(page.locator("header").first()).toBeVisible();

  await page.getByRole("button", { name: "Nova modalidade" }).click();
  await page.getByLabel(/^Nome da modalidade/).fill("Luta Marajoara");
  await page.getByRole("button", { name: "Criar" }).click();
  await expect(page.getByText("Modalidade criada.")).toBeVisible();
  const row = page.getByRole("row").filter({ hasText: "Luta Marajoara" });
  await expect(row).toContainText("Sem graduação");

  await page.getByRole("button", { name: "Editar graduação de Luta Marajoara" }).click();
  await page.getByRole("button", { name: "Adicionar Nível" }).click();
  await page.getByLabel("Nome do nível 1").fill("Iniciante");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Graduação padrão salva.")).toBeVisible();
  await expect(row).toContainText("1 nível");

  await page.getByRole("row").filter({ hasText: "Sambo" }).getByRole("button", { name: "Incluir no catálogo" }).click();
  await page.getByRole("button", { name: "Sim, Incluir" }).click();
  await expect(page.getByText("Modalidade incluída no catálogo.")).toBeVisible();
  await page.getByRole("button", { name: "Ações do pedido Aikido" }).click();
  await page.getByRole("menuitem", { name: "Recusar" }).click();
  await page.getByRole("button", { name: "Sim, Recusar" }).click();
  await expect(page.getByText("Nenhum pedido em aberto")).toBeVisible();
});

for (const scheme of ["light", "dark"] as const) {
  test(`@critical plataforma: Catálogo a 360 px sem rolagem lateral e sem violações no axe (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 360, height: 740 });
    await login(page);
    await open(page, "/plataforma/catalogo");
    await expect(page.getByRole("heading", { name: "Plataforma › Catálogo de modalidades", level: 1 })).toBeVisible();
    await expect(page.getByText("Sambo")).toBeVisible();
    expect(await violations(page)).toEqual([]);
    expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
    await page.getByRole("button", { name: "Editar graduação de Jiu-Jitsu" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    expect(await violations(page)).toEqual([]);
    expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
  });
}
