import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const violations = async (page: Page) => {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations);
};

async function login(page: Page, email: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: /Bem-vindo ao ctcore|^Olá/ })).toBeVisible();
}

// RF-AJU-04 (issue 175): Novidades pelo menu do avatar, dentro da moldura; o ponto some ao abrir; 360 px e axe nos dois temas.
for (const scheme of ["light", "dark"] as const) {
  test(`@critical Novidades (${scheme}): ponto no avatar, abre na moldura, Em Breve, 360 px e axe`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await login(page, "novidades@exemplo.com");
    const avatar = page.getByRole("button", { name: /Há novidades/ });
    await expect(avatar).toBeVisible();
    await avatar.click();
    await page.getByRole("menuitem", { name: "Novidades" }).click();
    await expect(page.getByRole("heading", { name: "Novidades", level: 1 })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Há novidades/ })).toHaveCount(0);
    await expect(page.getByRole("tab", { name: "Novidades", selected: true })).toBeVisible();
    expect(await violations(page)).toEqual([]);

    await page.getByRole("tab", { name: "Em Breve" }).click();
    await expect(page.getByText("Previsto").first()).toBeVisible();

    await page.setViewportSize({ width: 360, height: 800 });
    await expect(page.getByRole("tab", { name: "Em Breve", selected: true })).toBeVisible();
    expect(await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")).toBeLessThanOrEqual(0);
    expect(await violations(page)).toEqual([]);
  });
}

test("Novidades: o Professor não tem o item no menu do avatar", async ({ page }) => {
  await login(page, "prof@exemplo.com");
  await page.getByRole("button", { name: /Menu da Conta/ }).click();
  await expect(page.getByRole("menuitem", { name: "Minha Conta" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Novidades" })).toHaveCount(0);
});
