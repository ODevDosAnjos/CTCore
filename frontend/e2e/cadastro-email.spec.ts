import { expect, test } from "@playwright/test";

// RF-CAD-02: depois de enviar "Seus dados", o cadastro pede a confirmação do e-mail; abrir o link chega a "E-mail Confirmado" (com o botão para continuar) dentro da página pública.
test("@critical cadastro: envia os dados, pede a confirmação do e-mail e confirma pelo link", async ({ page }) => {
  await page.goto("/cadastro");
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
  await page.getByRole("button", { name: "Enviar Cadastro" }).click();
  await expect(page.getByRole("heading", { name: "Confirme Seu E-mail" })).toBeVisible();
  await expect(page.getByText(/m\*\*\*@exemplo\.test/)).toBeVisible();

  await page.goto("/cadastro/confirmar-email/valido");
  await expect(page.getByRole("heading", { name: "E-mail Confirmado" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: /menu/i })).toHaveCount(0);
});
