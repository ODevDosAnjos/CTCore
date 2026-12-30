import { createRequire } from "node:module";
import { expect, test, type Page } from "@playwright/test";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");

const noSideScroll = async (page: Page) => expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(360);
const accessible = async (page: Page) => {
  await page.addScriptTag({ path: axePath });
  expect(await page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations)).toEqual([]);
};

// RF-CAD-04 (issue 149): o login leva ao assistente, as sete etapas a 360 px e nos dois temas, e o Início volta dentro da moldura.
for (const scheme of ["light", "dark"] as const) {
  test(`@critical assistente de boas-vindas: etapas, concluir e Início na moldura (${scheme})`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.goto("/entrar");
    await page.getByLabel("E-mail").fill("novo@exemplo.com");
    await page.getByLabel("Senha").fill("segredo123");
    await page.getByRole("button", { name: "Entrar" }).click();

    await expect(page).toHaveURL(/\/assistente$/);
    await expect(page.getByLabel("CEP")).toBeVisible();
    await noSideScroll(page);
    await accessible(page);
    await page.getByRole("button", { name: "Salvar e Continuar" }).click();

    for (const name of ["Modalidades", "Faixas Etárias", "Professores e Turmas", "Planos", "Alunos"]) {
      await expect(page.getByRole("heading", { level: 2, name, exact: true }).first()).toBeVisible();
      await noSideScroll(page);
      await accessible(page);
      await page.getByRole("button", { name: "Pular" }).click();
    }
    await expect(page.getByLabel("Chave Pix da Academia")).toBeVisible();
    await noSideScroll(page);
    await accessible(page);

    await page.getByRole("button", { name: "Concluir e Ir para o Início" }).click();
    await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
    await expect(page.getByRole("navigation").first()).toBeVisible();
  });
}
