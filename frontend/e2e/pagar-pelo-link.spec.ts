import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const violations = async (page: Page) => {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations);
};
const noOverflow = (page: Page) => page.evaluate("document.documentElement.scrollWidth <= window.innerWidth");

// RN-COB-21 (issue 1290): o link do e-mail abre sem sessão e sem moldura, paga na página do provedor (no MSW, o simulador) e volta confirmado, em 360 px.
for (const colorScheme of ["light", "dark"] as const) {
  test(`@critical pagar pelo link sem login (${colorScheme}): abre, paga e vê a confirmação`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/pagar/link-aberto");
    await expect(page.getByRole("heading", { name: "Cobrança de Lia" })).toBeVisible();
    await expect(page.getByRole("navigation")).toHaveCount(0);
    expect(await noOverflow(page)).toBe(true);
    expect(await violations(page)).toEqual([]);

    await page.getByRole("button", { name: /^Pagar R\$\s120,00$/ }).click();
    await expect(page.getByRole("heading", { name: "Pagamento Simulado" })).toBeVisible();
    await page.getByRole("button", { name: "Aprovar" }).click();
    await page.getByRole("link", { name: "Voltar ao Sistema" }).click();

    await expect(page).toHaveURL(/\/pagar\/link-aberto\?resultado=sucesso$/);
    await expect(page.getByText("Pagamento confirmado.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Baixar Recibo 7" })).toHaveAttribute("href", "/api/v1/public/receipts/ABCDEF0123456789/pdf");
    await expect(page.getByRole("button", { name: /^Pagar/ })).toHaveCount(0);
    expect(await noOverflow(page)).toBe(true);
    expect(await violations(page)).toEqual([]);
  });
}
