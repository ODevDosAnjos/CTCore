import { expect, test } from "@playwright/test";

// RF-CAD-03: do link do e-mail ao aceite, pagamento no cartão e "Sua Academia Está Ativa", tudo na página pública.
test("@critical cadastro: aceita os documentos, paga no cartão e ativa a academia", async ({ page }) => {
  await page.goto("/cadastro/confirmar-email/valido");
  await page.getByRole("button", { name: "Continuar o Cadastro" }).click();
  await expect(page.getByText("Etapa 3 de 3: Aceite e Pagamento")).toBeVisible();
  await expect(page.getByRole("navigation", { name: /menu/i })).toHaveCount(0);

  const pay = page.getByRole("button", { name: /^Pagar .* e Ativar$/ });
  await expect(pay).toBeDisabled();
  for (const name of [/Termos de uso/, /tratamento de dados/, /política de privacidade/]) await page.getByRole("checkbox", { name }).check();
  await page.getByRole("textbox", { name: /^Número do cartão/ }).fill("4242424242424242");
  await page.getByRole("textbox", { name: /^Nome impresso/ }).fill("Maria Teste");
  await page.getByRole("textbox", { name: /^Validade/ }).fill("12/45");
  await page.getByRole("textbox", { name: /^Código de segurança/ }).fill("123");
  await pay.click();

  await expect(page.getByRole("heading", { name: "Sua Academia Está Ativa" })).toBeVisible();
  await page.getByRole("link", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/entrar$/);
});
