import { expect, test } from "@playwright/test";

// RF-ACE-02: convite válido mostra nome e e-mail, exige senha forte e igual, entra; convite vencido explica.
test("@critical Convite e criação de senha", async ({ page }) => {
  await page.goto("/convite/valido");
  await expect(page.getByLabel("Nome")).toHaveValue("Nova Pessoa");
  await expect(page.getByLabel("E-mail")).toHaveValue("novo@exemplo.com");

  const botao = page.getByRole("button", { name: "Criar Senha e Entrar" });
  await page.getByLabel("Senha", { exact: true }).fill("fraca");
  await page.getByLabel("Repita a Senha").fill("fraca");
  await expect(botao).toBeDisabled();

  await page.getByLabel("Senha", { exact: true }).fill("Senha123");
  await page.getByLabel("Repita a Senha").fill("Senha123");
  await expect(botao).toBeEnabled();
  await botao.click();
  await expect(page.getByRole("heading", { name: /Bem-vindo ao ctcore|^Olá/ })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/convite/vencido");
  await expect(page.getByRole("heading", { name: "Este Convite Venceu" })).toBeVisible();
});

// RN-ACE-07, RN-ACE-17 (#1171): com as duas etapas ligadas, o convite é aceito com a senha, mas a entrada espera o código.
test("@critical Convite de quem tem duas etapas", async ({ page }) => {
  await page.goto("/convite/duas-etapas");
  await page.getByLabel("Sua Senha Atual").fill("segredo123");
  await page.getByRole("button", { name: "Aceitar e Entrar" }).click();
  await expect(page.getByText("Convite aceito.", { exact: false })).toBeVisible();
  await expect(page).toHaveURL(/\/entrar$/);
  await page.getByLabel("Código").fill("000000");
  await expect(page.getByRole("alert")).toContainText("Código incorreto");
  await page.getByLabel("Código").fill("123456");
  await expect(page.getByRole("heading", { name: /Bem-vindo ao ctcore|^Olá/ })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});
