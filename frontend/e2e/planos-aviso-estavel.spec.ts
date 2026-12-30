import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

// RN-PLA-02, R12 (#917): frequência até os dias com turma e aviso de reajuste estável. Dados fictícios do MSW.
async function login(page: Page, email: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
}
const abre = (page: Page, path: string) =>
  page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);

test("@critical planos: abre na moldura, frequência vai até os dias com turma e o aviso do reajuste não some ao digitar", async ({ page }) => {
  await login(page, "ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await abre(page, "/planos");
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: "Planos" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Academia" })).toHaveCount(0);

  // Judô do Centro tem turma em terça e quinta: 1x, 2x e Livre.
  await page.getByRole("button", { name: "Ações do plano Judô Mensal" }).click();
  await page.getByRole("menuitem", { name: "Editar" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Frequência").locator("option")).toHaveText(["1x por Semana", "2x por Semana", "Livre"]);

  // O aviso existe ao abrir e permanece enquanto o valor muda, inclusive vazio por instante.
  const aviso = dialog.getByText(/afetados? a partir da próxima cobrança/);
  await expect(aviso).toBeVisible();
  const valor = dialog.getByLabel(/^Novo valor/i);
  for (const digitos of ["18000", "", "19000", "20000"]) {
    await valor.click();
    await page.keyboard.press("Control+A");
    await page.keyboard.press("Backspace");
    if (digitos) await valor.pressSequentially(digitos);
    await expect(aviso).toBeVisible();
    await expect(dialog.getByText(/Calculando/)).toHaveCount(0);
  }
});
