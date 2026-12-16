import { expect, test, type Page } from "@playwright/test";

async function loginAs(page: Page, email: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
}

// A sessão simulada vive na memória da página: a navegação vai pelo roteador, como um clique em link interno.
async function open(page: Page, path: string) {
  await page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);
}

// RF-ASS-01 a RF-ASS-03 (issue 128): a tela abre dentro da moldura, o Coordenador paga uma fatura em Pix e agenda o cancelamento.
test("@critical assinatura: abre na moldura, paga a fatura aberta e agenda o cancelamento", async ({ page }) => {
  await loginAs(page, "ana@exemplo.com");
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/configuracoes/assinatura");
  await expect(page.getByRole("heading", { name: "Assinatura", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Resumo", selected: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Vagas de Administrador" })).toBeVisible();

  await page.getByRole("tab", { name: "Faturas" }).click();
  await page.getByRole("button", { name: /Pagar a fatura/ }).first().click();
  await page.getByRole("radio", { name: "Pix" }).check();
  await page.getByRole("button", { name: "Gerar Pix" }).click();
  await expect(page.getByText(/Aguardando confirmação/)).toBeVisible();
  await page.getByRole("button", { name: "Concluir" }).click();

  await page.getByRole("tab", { name: "Pagamento" }).click();
  await page.getByRole("button", { name: "Cancelar Assinatura" }).click();
  const dialog = page.getByRole("dialog", { name: "Cancelar Assinatura" });
  await dialog.getByLabel("Digite a palavra").fill("CANCELAR");
  await dialog.getByLabel("Sua Senha").fill("segredo123");
  await dialog.getByRole("button", { name: "Confirmar Cancelamento" }).click();
  await expect(page.getByText(/A assinatura funciona até/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancelar Assinatura" })).toHaveCount(0);

  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(360);
});
