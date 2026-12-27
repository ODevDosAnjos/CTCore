import { createRequire } from "node:module";
import { expect, test } from "@playwright/test";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");

// Issue 152 (RF-IMP-01): a aba Importar e exportar dentro da moldura, modelo, desfazer, 360 px e axe.
test("Importar e exportar: abre na moldura, baixa o modelo, desfaz um lote e cabe a 360 px", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("admin@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: /^Olá|Bem-vindo/ })).toBeVisible();

  const nav = page.getByRole("navigation", { name: "Menu Principal" });
  await nav.getByText("Configurações", { exact: true }).click();
  await nav.getByRole("link", { name: "Dados e Segurança" }).click();
  await page.getByRole("tab", { name: "Importar e Exportar" }).click();
  await expect(page).toHaveURL(/aba=importar-exportar/);
  await expect(nav).toBeVisible();

  const main = page.getByRole("main");
  await page.getByRole("button", { name: "Baixar modelo de Planos" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Arquivo CSV" }).click();
  expect((await download).suggestedFilename()).toBe("modelo-planos.csv");

  await page.setViewportSize({ width: 360, height: 800 });
  await expect(main.getByRole("table")).toHaveCount(0);
  await main.getByRole("button", { name: /^Desfazer importação de Alunos/ }).click();
  const dialog = page.getByRole("dialog", { name: "Desfazer Importação?" });
  await dialog.getByRole("button", { name: "Sim, Desfazer" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(main.getByText(/^Desfeita em/)).toBeVisible();
  expect(await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")).toBeLessThanOrEqual(0);
  await page.addScriptTag({ path: axePath });
  expect(await page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations)).toEqual([]);
});
