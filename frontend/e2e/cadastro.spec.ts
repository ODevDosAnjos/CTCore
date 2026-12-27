import { expect, test } from "@playwright/test";

// RF-CAD-01: o cadastro público abre sem sessão, confere o cupom e chega a "Confirme Seu E-mail" dentro da página pública.
test("@critical cadastro: preenche, confere o cupom e envia", async ({ page }) => {
  await page.goto("/cadastro");
  await expect(page.getByRole("heading", { name: "Cadastro" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: /menu/i })).toHaveCount(0);

  await page.getByLabel(/^Nome da academia/).fill("Academia Fictícia");
  await page.getByLabel(/^CNPJ ou CPF/).fill("52998224725");
  await page.getByLabel(/^Nome do responsável/).fill("Maria Teste");
  await page.getByLabel(/^E-mail/).fill("maria@exemplo.test");
  await page.getByLabel(/^Celular/).fill("11912345678");
  await page.getByLabel(/^Senha/).fill("Zq7wertyuiop");
  await page.getByRole("checkbox", { name: "Boxe" }).check();
  await page.getByLabel(/^Cidade/).fill("São Paulo");
  await page.getByLabel(/^UF/).selectOption("SP");
  await page.getByLabel(/^Como conheceu/).selectOption({ label: "Google" });
  await page.getByLabel(/^Cupom/).fill("bemvindo10");
  await expect(page.getByText(/Cupom válido: 10% de desconto/)).toBeVisible();

  await page.getByRole("button", { name: "Enviar Cadastro" }).click();
  await expect(page.getByRole("heading", { name: "Confirme Seu E-mail" })).toBeVisible();
  await expect(page).toHaveURL(/\/cadastro\/email\/[0-9a-f-]+$/);
});
