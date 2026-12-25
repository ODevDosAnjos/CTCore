import { expect, test } from "@playwright/test";

// RF-CAD-03: do link do e-mail ao aceite, pagamento na página do provedor e "Sua Academia Está Ativa", tudo na página pública.
test("@critical cadastro: aceita os documentos, paga na página do provedor e ativa a academia", async ({ page }) => {
  await page.goto("/cadastro/confirmar-email/valido");
  await page.getByRole("button", { name: "Continuar o Cadastro" }).click();
  await expect(page.getByText("Etapa 3 de 3: Aceite e Pagamento")).toBeVisible();
  await expect(page.getByRole("navigation", { name: /menu/i })).toHaveCount(0);

  const pay = page.getByRole("button", { name: /^Pagar R\$/ });
  await expect(pay).toBeDisabled();
  for (const name of [/Termos de uso/, /tratamento de dados/, /política de privacidade/]) await page.getByRole("checkbox", { name }).check();
  await pay.click();

  await page.getByRole("button", { name: "Aprovar" }).click();
  await page.getByRole("link", { name: "Voltar ao Sistema" }).click();
  await expect(page).toHaveURL(/\/cadastro\/aceite\/.+\?retorno=sucesso$/);

  await expect(page.getByRole("heading", { name: "Sua Academia Está Ativa" })).toBeVisible();
  await page.getByRole("link", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/entrar$/);
});
