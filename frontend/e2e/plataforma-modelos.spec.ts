import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const violations = async (page: Page) => {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations);
};
const open = (page: Page, path: string) => page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);

async function fill(page: Page, email: string) {
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
}

async function login(page: Page) {
  await page.clock.install({ time: new Date("2026-12-15T15:00:00Z") });
  await page.goto("/entrar");
  await fill(page, "plataforma@exemplo.com");
  await page.getByLabel("Código").fill("123456");
  await expect(page).toHaveURL(/\/plataforma$/);
}

// RF-PNL-07 (RNF-56): o Dono publica os Termos dentro da moldura, e o Coordenador aceita a versão nova no acesso seguinte.
test("@critical plataforma: Modelos abre na moldura; versão nova dos Termos pede novo aceite do Coordenador", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  const menu = page.getByRole("navigation", { name: "Menu Principal" });
  await menu.getByRole("link", { name: "Modelos" }).click();
  await expect(page).toHaveURL(/\/plataforma\/modelos$/);
  await expect(page.getByRole("heading", { name: "Plataforma › Modelos", level: 1 })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Modelos" })).toHaveAttribute("aria-current", "page");

  await page.getByRole("button", { name: "Editar Termos de uso" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: /^Texto/ }).fill("## Mudança\n\nTexto novo dos Termos de uso para o aceite.");
  await dialog.getByRole("button", { name: "Publicar Nova Versão" }).click();
  await expect(page.getByText("Nova versão publicada.", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: /Menu da Conta/ }).first().click();
  await page.getByRole("menuitem", { name: "Sair da Conta" }).click();
  await fill(page, "ana@exemplo.com");
  await expect(page).toHaveURL(/\/aceite-documentos$/);
  await expect(page.getByRole("heading", { name: "Novo Aceite" })).toBeVisible();
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 360, height: 740 });
    expect(await violations(page)).toEqual([]);
    expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
  }
  await page.getByRole("checkbox", { name: /Termos de uso \(versão 2\)/ }).check();
  await page.getByRole("button", { name: "Aceitar e Continuar" }).click();
  await expect(page).toHaveURL(/\/$/);
});

for (const scheme of ["light", "dark"] as const) {
  test(`@critical plataforma: Modelos a 360 px sem rolagem lateral e sem violações no axe (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 360, height: 740 });
    await login(page);
    await open(page, "/plataforma/modelos");
    await expect(page.getByRole("heading", { name: "Plataforma › Modelos", level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: "Editar Boas-vindas" })).toBeVisible();
    expect(await violations(page)).toEqual([]);
    expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
    await page.getByRole("button", { name: "Editar Boas-vindas" }).click();
    await expect(page.getByRole("dialog").getByLabel(/^Assunto/)).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });
}
