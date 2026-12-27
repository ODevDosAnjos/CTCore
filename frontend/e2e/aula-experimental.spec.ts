import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const violations = async (page: Page) => {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations);
};

// RF-AEX-01 (issue 155): a página pública abre sem sessão e sem moldura, envia o pedido e cabe em 360 px, sem violações nos dois temas.
for (const colorScheme of ["light", "dark"] as const) {
  test(`aula experimental (${colorScheme}): abre, envia e mostra o pedido enviado`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/aula/unidade-centro");
    await expect(page.getByRole("heading", { name: "Aula Experimental Grátis" })).toBeVisible();
    await expect(page.getByRole("navigation")).toHaveCount(0);
    expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
    expect(await violations(page)).toEqual([]);

    await page.getByLabel(/^Seu nome/).fill("Visitante Sintético");
    await page.getByLabel(/^WhatsApp/).fill("21900000155");
    await page.getByRole("checkbox", { name: "Li e aceito a política de privacidade" }).check();
    await page.getByRole("button", { name: "Pedir Aula Experimental" }).click();
    await expect(page.getByRole("heading", { name: "Pedido Enviado" })).toBeVisible();
    expect(await page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")).toBe(true);
    expect(await violations(page)).toEqual([]);
  });
}
