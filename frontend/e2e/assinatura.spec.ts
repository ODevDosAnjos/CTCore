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

// RF-ASS-01 a RF-ASS-03 (issue 128): a tela abre dentro da moldura, o Coordenador paga uma fatura na página do provedor e agenda o cancelamento.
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
  await page.getByRole("button", { name: "Aprovar" }).click();
  await page.getByRole("link", { name: "Voltar ao Sistema" }).click();
  const paid = page.getByRole("dialog", { name: "Pagamento" });
  await expect(paid.getByText(/Fatura paga/)).toBeVisible();
  await expect(page).toHaveURL(/aba=faturas&pagamento=.+&resultado=sucesso$/);
  await paid.getByRole("button", { name: "Fechar" }).last().click();
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();

  await page.getByRole("tab", { name: "Pagamento" }).click();
  await page.getByRole("button", { name: "Cancelar Assinatura" }).click();
  const dialog = page.getByRole("dialog", { name: "Cancelar Assinatura" });
  await dialog.getByLabel("Digite a palavra").fill("CANCELAR");
  await dialog.getByLabel("Sua Senha").fill("segredo123");
  await dialog.getByRole("button", { name: "Confirmar Cancelamento" }).click();
  await expect(page.getByText(/A assinatura funciona até/).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancelar Assinatura" })).toHaveCount(0);

  await page.setViewportSize({ width: 360, height: 740 });
  expect(await page.evaluate("document.documentElement.scrollWidth")).toBeLessThanOrEqual(360);
});

// RF-ASS-04 (issue 131): em atraso, a faixa aparece no Início e "Pagar fatura" leva às faturas, dentro da moldura.
test("@critical assinatura em atraso: a faixa aparece no Início e leva às faturas", async ({ page }) => {
  await page.goto("/entrar");
  await page.waitForFunction("window.__mswOverride");
  await page.evaluate(() => {
    const body = { status: "OVERDUE", notice: "OVERDUE", cycleStart: "2026-12-01", cycleEnd: "2027-01-01", seatsNow: 2, seatsPeak: 3, discount: null, nextInvoice: null, courtesyUntil: null, exportUntil: null, seatList: [], exportDays: 30, billing: { holderName: null, holderDocument: null, billingEmail: null } };
    (globalThis as unknown as { __mswOverride: (spec: unknown) => void }).__mswOverride({ method: "get", path: "/subscription", status: 200, body });
  });
  // sem recarregar a página: o override vive na memória dela
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  const faixa = page.getByRole("region", { name: "Aviso da assinatura" });
  await expect(faixa).toContainText("Assinatura em Atraso");
  await faixa.getByRole("link", { name: "Pagar fatura" }).click();
  await expect(page).toHaveURL(/\/configuracoes\/assinatura\?aba=faturas$/);
  await expect(page.getByRole("tab", { name: "Faturas", selected: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();
  await expect(faixa).toBeVisible();
});

// RF-ASS-05 (issue 132): em somente leitura, Cobranças abre dentro da moldura com "Nova cobrança" desabilitada e explicada; a consulta segue ativa.
test("@critical somente leitura: Cobranças abre na moldura com o botão de escrita desabilitado e explicado", async ({ page }) => {
  await page.goto("/entrar");
  await page.waitForFunction("window.__mswOverride");
  await page.evaluate(() => {
    const body = { status: "READ_ONLY", notice: "READ_ONLY", cycleStart: "2026-12-01", cycleEnd: "2027-01-01", seatsNow: 2, seatsPeak: 3, discount: null, nextInvoice: null, courtesyUntil: null, exportUntil: null, seatList: [], exportDays: 30, billing: { holderName: null, holderDocument: null, billingEmail: null } };
    (globalThis as unknown as { __mswOverride: (spec: unknown) => void }).__mswOverride({ method: "get", path: "/subscription", status: 200, body });
  });
  await page.getByLabel("E-mail").fill("ana@exemplo.com");
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Olá, Ana" })).toBeVisible();
  await open(page, "/cobrancas");
  await expect(page.getByRole("heading", { name: "Cobranças", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Menu Principal" })).toBeVisible();
  const novo = page.getByRole("button", { name: "Nova cobrança" });
  await expect(novo).toHaveAttribute("aria-disabled", "true");
  await expect(novo).toHaveAccessibleDescription("Assinatura em somente leitura: pague a fatura para voltar a cadastrar e alterar.");
  await novo.click({ force: true });
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
