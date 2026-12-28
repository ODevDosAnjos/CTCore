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

// RF-AJU-05 (issue 134): o chamado pelo menu da conta, dentro da moldura; 360 px e axe nos dois temas.
for (const scheme of ["light", "dark"] as const) {
  test(`@critical Falar com o suporte (${scheme}): abre na moldura, envia, 360 px e axe`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await login(page, "ana@exemplo.com");
    await page.getByRole("button", { name: /Menu da Conta/ }).click();
    await page.getByRole("menuitem", { name: "Falar com o Suporte" }).click();
    const dialog = page.getByRole("dialog", { name: "Falar com o Suporte" });
    await expect(dialog).toContainText("1 dia útil");
    expect(await violations(page)).toEqual([]);

    await page.setViewportSize({ width: 360, height: 800 });
    await expect(dialog.getByRole("button", { name: "Abrir Chamado" })).toBeInViewport();
    expect(await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")).toBeLessThanOrEqual(0);
    expect(await violations(page)).toEqual([]);

    await dialog.getByRole("textbox").fill("Preciso de ajuda com a chamada.");
    await dialog.getByRole("button", { name: "Abrir Chamado" }).click();
    await expect(dialog.getByText("Chamado Aberto")).toBeVisible();
  });
}

test("@critical Falar com o suporte a 360 px: a entrada está no menu em tela cheia", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await login(page, "ana@exemplo.com");
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("button", { name: "Falar com o Suporte" }).click();
  const dialog = page.getByRole("dialog", { name: "Falar com o Suporte" });
  await dialog.getByRole("button", { name: "Abrir Chamado" }).click();
  await expect(dialog.getByText("Chamado Aberto")).toBeVisible();
});
