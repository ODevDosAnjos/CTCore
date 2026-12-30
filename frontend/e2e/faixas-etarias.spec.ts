import { expect, test, type Page } from "@playwright/test";

async function open(page: Page, path: string) {
  await page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
}

// RF-MOD-04: o Coordenador cria uma faixa etária e a vê na lista ao voltar à tela.
test("@critical Coordenador cria uma faixa etária", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Menu Principal" });
  await nav.getByText("Configurações", { exact: true }).click();
  await expect(nav.getByRole("link", { name: "Academia", exact: true })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Faixas Etárias" })).toHaveCount(0);
  await open(page, "/configuracoes/academia?aba=faixas-etarias"); // o link recarrega a página e a sessão simulada se perderia
  await expect(page.getByRole("tab", { name: "Faixas Etárias", selected: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: "Adulto", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Nova faixa etária" }).click();
  const dialog = page.getByRole("dialog", { name: "Nova faixa etária" });
  await dialog.getByLabel("Nome da Faixa").fill("Master");
  await dialog.getByLabel("Idade Mínima").fill("35");
  await dialog.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("cell", { name: "Master", exact: true })).toBeVisible();

  await open(page, "/");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/configuracoes/academia?aba=faixas-etarias");
  await expect(page.getByRole("cell", { name: "Master", exact: true })).toBeVisible();
});
