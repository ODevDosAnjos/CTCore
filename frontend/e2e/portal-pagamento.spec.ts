import { createRequire } from "node:module";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const violations = async (page: Page) => {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations);
};
const noOverflow = (page: Page) => page.evaluate("document.documentElement.scrollWidth <= window.innerWidth");
// recarregar perderia a sessão simulada: navega pelo histórico
const go = (page: Page, path: string) => page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);

async function login(page: Page, email: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: /^Olá/ })).toBeVisible();
}

const CENTRO = "00000000-0000-0000-0000-000000000021";
const SECOND_CHARGE = "00000000-0000-0000-0000-0000000007c1";
const CHILD_TWO = "00000000-0000-0000-0000-000000000703";

// A Coordenação conecta a unidade Centro ao pagamento online e a família entra de novo (o MSW começa com a unidade não conectada).
async function connectCentro(page: Page, email = "familia@exemplo.com") {
  await page.evaluate(async ([unit, back]) => {
    const post = (path: string, body?: unknown) => fetch(`/api/v1${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    await post("/auth/login", { email: "ana@exemplo.com", password: "segredo123" });
    const r = await post(`/units/${unit}/payment-connection`);
    if (!r.ok) throw new Error(`conexão do caso: ${r.status}`);
    await post("/auth/login", { email: back, password: "segredo123" });
  }, [CENTRO, email]);
}

// RF-PAG-02, RN-COB-21 (issue 98): janela "Pagar" do portal a 360 px, nos dois temas, e o link "Pagar agora" do e-mail.
test.describe("pagamento pelo portal a 360 px", () => {
  test.use({ viewport: { width: 360, height: 740 } });

  for (const scheme of ["light", "dark"] as const) {
    test(`@critical Responsável pagando dois filhos: escolhe as duas cobranças, vê o total e os nomes, inicia o Pix e passa no axe (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await login(page, "familia@exemplo.com");
      await page.waitForFunction("window.__mswOverride");
      // No cenário do MSW os dois filhos estudam em unidades diferentes: o Financeiro da família e as opções vêm com uma cobrança de cada um, na mesma unidade conectada.
      await page.evaluate(async () => {
        const override = (spec: unknown) => (globalThis as unknown as { __mswOverride: (spec: unknown) => void }).__mswOverride(spec);
        const base = (await (await fetch("/api/v1/portal/finance?scope=FAMILY")).json()) as { students: { id: string; name: string }[] } & Record<string, unknown>;
        const centro = { id: "00000000-0000-0000-0000-000000000021", name: "Centro" };
        const [one, two] = base.students;
        const open = [
          { id: "00000000-0000-0000-0000-0000000007a1", student: one, referenceLabel: "Judô · out/2026", amountCents: 9000 },
          { id: "00000000-0000-0000-0000-0000000007a2", student: two, referenceLabel: "Jiu-Jitsu · out/2026", amountCents: 5000 },
        ].map((c) => ({ id: c.id, studentId: c.student.id, studentName: c.student.name, type: "MONTHLY", description: null, referenceLabel: c.referenceLabel, referenceMonth: "2026-10", dueOn: "2026-10-10", situation: "DUE_SOON", amountCents: c.amountCents, planCents: c.amountCents, benefitCents: 0, canPay: true, modality: null, unit: centro }));
        override({ method: "get", path: "/portal/finance", status: 200, body: { ...base, scope: "FAMILY", familyOpenCents: 14000, open, history: [] } });
        override({
          method: "get",
          path: "/portal/payments/options",
          status: 200,
          body: { online: true, unit: centro, totalCents: 14000, methods: ["PIX", "CREDIT_CARD", "DEBIT_CARD"], charges: open.map((c) => ({ chargeId: c.id, studentId: c.studentId, studentName: c.studentName, referenceLabel: c.referenceLabel, dueOn: c.dueOn, amountCents: c.amountCents })) },
        });
        const expiresAt = new Date(Date.now() + 30 * 60_000).toISOString();
        override({ method: "post", path: "/portal/payments", status: 201, body: { id: "00000000-0000-0000-0000-0000000007a9", status: "CREATED", method: "PIX", amountCents: 14000, pixCode: "SIMULADOR-PIX-dois-filhos", expiresAt } });
      });
      await go(page, "/portal/financeiro?visao=familia");

      const open = page.getByRole("region", { name: "Em Aberto" });
      await open.getByRole("checkbox", { name: "Selecionar Judô · out/2026" }).check();
      await open.getByRole("checkbox", { name: "Selecionar Jiu-Jitsu · out/2026" }).check();
      await expect(open.getByRole("status")).toContainText(/2 selecionadas · R\$\s140,00/);
      await open.getByRole("button", { name: /^Pagar R\$\s140,00$/ }).click();

      const dialog = page.getByRole("dialog", { name: "Pagar" });
      const list = dialog.getByRole("list", { name: "Cobranças Deste Pagamento" });
      await expect(list.getByRole("listitem")).toHaveCount(2);
      await expect(dialog.getByText(/^R\$\s140,00$/)).toBeVisible();
      await expect(dialog.getByRole("radio", { name: "Pix" })).toBeChecked();
      await expect(dialog.getByText("Pagamento processado pelo Mercado Pago")).toBeVisible();
      await expect(dialog).not.toContainText(/taxa|boleto|whatsapp/i);
      expect(await noOverflow(page)).toBe(true);
      expect(await violations(page)).toEqual([]);

      await dialog.getByRole("button", { name: /^Gerar Pix de R\$\s140,00$/ }).click();
      // Issue 99: o Pix iniciado vira o passo "Pagar com Pix", com o total único.
      const pix = page.getByRole("dialog", { name: "Pagar com Pix" });
      await expect(pix.getByText(/^R\$\s140,00$/)).toBeVisible();
      await expect(pix.getByRole("textbox", { name: "Código Pix copia e cola" })).toHaveValue("SIMULADOR-PIX-dois-filhos");
      expect(await violations(page)).toEqual([]);
    });
  }

  // RF-PAG-03, RN-PAG-06 (issue 99): quem paga (no MSW, o responsável financeiro do Filho Dois; o aluno adulto do cenário não tem cobrança aberta) paga por Pix e a janela confirma sozinha quando o provedor aprova (no MSW, pelo __mswOverride da situação).
  for (const scheme of ["light", "dark"] as const) {
    test(`@critical Pagamento por Pix com baixa automática (simulador) (${scheme})`, async ({ page }) => {
      await page.clock.install({ time: new Date("2026-12-08T12:00:00Z") });
      await page.emulateMedia({ colorScheme: scheme });
      await login(page, "familia@exemplo.com");
      await connectCentro(page);
      await page.waitForFunction("window.__mswOverride");
      const ATTEMPT = "00000000-0000-0000-0000-0000000007b9";
      const charge = await page.evaluate(async ({ attempt, student, chargeId }) => {
        const override = (spec: unknown) => (globalThis as unknown as { __mswOverride: (spec: unknown) => void }).__mswOverride(spec);
        const finance = (await (await fetch(`/api/v1/portal/finance?studentId=${student}`)).json()) as { open: { id: string; amountCents: number; referenceLabel: string }[] } & Record<string, unknown>;
        const first = finance.open.find((c) => c.id === chargeId)!;
        const body = { id: attempt, status: "CREATED", method: "PIX", amountCents: first.amountCents, pixCode: "SIMULADOR-PIX-e2e", expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(), paidAt: null, timezone: null, receipts: [] };
        override({ method: "post", path: "/portal/payments", status: 201, body });
        override({ method: "get", path: `/portal/payments/${attempt}`, status: 200, body });
        return { id: first.id, label: first.referenceLabel, finance };
      }, { attempt: ATTEMPT, student: CHILD_TWO, chargeId: SECOND_CHARGE });
      await go(page, `/portal/financeiro?aluno=${CHILD_TWO}`);

      const open = page.getByRole("region", { name: "Em Aberto" });
      await open.getByRole("checkbox", { name: new RegExp(`^Selecionar ${charge.label}`) }).check();
      await open.getByRole("button", { name: /^Pagar R\$/ }).click();
      await page.getByRole("dialog", { name: "Pagar" }).getByRole("button", { name: /^Gerar Pix de R\$/ }).click();

      const pix = page.getByRole("dialog", { name: "Pagar com Pix" });
      await expect(pix.getByRole("img", { name: /^QR Code do Pix de R\$/ })).toBeVisible();
      await expect(pix.getByRole("textbox", { name: "Código Pix copia e cola" })).toHaveValue("SIMULADOR-PIX-e2e");
      await expect(pix.getByRole("timer")).toHaveText(/^Vale por (30:00|29:\d\d)$/);
      await expect(pix.getByText("Esta tela confirma sozinha quando o pagamento chegar.")).toBeVisible();
      await expect(pix).not.toContainText(/taxa|boleto|débito automático|whatsapp/i);
      expect(await noOverflow(page)).toBe(true);
      expect(await violations(page)).toEqual([]);

      // O provedor aprova e o aviso dá a baixa: a situação passa a aprovada e a cobrança sai das abertas.
      await page.evaluate(({ attempt, charge }) => {
        const override = (spec: unknown) => (globalThis as unknown as { __mswOverride: (spec: unknown) => void }).__mswOverride(spec);
        const receipts = [{ chargeId: charge.id, reference: charge.label, number: 7, code: "RC-MOCK-e2e" }];
        override({ method: "get", path: `/portal/payments/${attempt}`, status: 200, body: { id: attempt, status: "APPROVED", method: "PIX", amountCents: charge.finance.open.find((c) => c.id === charge.id)!.amountCents, pixCode: "SIMULADOR-PIX-e2e", expiresAt: null, paidAt: "2026-12-08T12:05:00Z", timezone: "America/Sao_Paulo", receipts } });
        override({ method: "get", path: "/portal/finance", status: 200, body: { ...charge.finance, open: charge.finance.open.filter((c) => c.id !== charge.id) } });
      }, { attempt: ATTEMPT, charge });
      const url = page.url();
      await page.clock.runFor(5_000);
      await expect(pix.getByText("Pagamento Confirmado")).toBeVisible();
      // Issue 102 (CA10): meio, data e hora, referência e o recibo para baixar.
      const done = pix.getByRole("status").filter({ hasText: "Pagamento Confirmado" });
      await expect(done).toContainText("Pix");
      await expect(done).toContainText("08/12/2026 09h05");
      await expect(done).toContainText(charge.label);
      await expect(done.getByRole("link", { name: "Baixar Recibo Nº 7" })).toHaveAttribute("href", "/api/v1/portal/receipts/RC-MOCK-e2e/pdf");
      await expect(pix).not.toContainText(/taxa|boleto|débito automático|whatsapp/i);
      expect(await noOverflow(page)).toBe(true);
      expect(page.url()).toBe(url);
      expect(await violations(page)).toEqual([]);
      await pix.getByRole("button", { name: "Fechar" }).last().click();
      await expect(pix).toBeHidden();
      await expect(open.getByRole("checkbox", { name: new RegExp(charge.label) })).toHaveCount(0);
    });
  }

  // RF-PAG-04, RN-PAG-08 (issue 100): quem paga (no MSW, o responsável financeiro do Filho Dois) paga com cartão; o simulador recusa o final 0002 e aprova os outros.
  // Os dados do cartão ficam no navegador: nenhuma requisição leva o número digitado.
  test("@critical Pagamento por cartão: recusado, tentar outro cartão e aprovado", async ({ page }) => {
    await page.clock.install({ time: new Date("2026-12-08T12:00:00Z") });
    const sent: string[] = [];
    page.on("request", (r) => sent.push(`${r.url()} ${r.postData() ?? ""}`));
    await login(page, "familia@exemplo.com");
    await connectCentro(page);
    await go(page, `/portal/financeiro?aluno=${CHILD_TWO}`);
    await expect(page.getByRole("navigation", { name: "Portal" })).toHaveCount(1);

    const open = page.getByRole("region", { name: "Em Aberto" });
    await open.getByRole("checkbox", { name: /^Selecionar Mensalidade de Judô/ }).check();
    await open.getByRole("button", { name: /^Pagar R\$/ }).click();
    const choice = page.getByRole("dialog", { name: "Pagar" });
    await choice.getByRole("radio", { name: "Cartão de crédito" }).check();
    await choice.getByRole("button", { name: /^Pagar R\$\s50,00 no cartão$/ }).click();

    const card = page.getByRole("dialog", { name: "Pagar com Cartão" });
    const fill = async (number: string) => {
      await card.getByRole("textbox", { name: /^Número do cartão/ }).fill(number);
      await card.getByRole("textbox", { name: /^Nome impresso no cartão/ }).fill("Fulano de Teste");
      await card.getByRole("textbox", { name: /^Validade/ }).fill("12/30");
      await card.getByRole("textbox", { name: /^Código de segurança/ }).fill("123");
      await card.getByRole("button", { name: /^Pagar R\$\s50,00$/ }).click();
    };
    await expect(card.getByText("Pagamento processado pelo Mercado Pago")).toBeVisible();
    expect(await noOverflow(page)).toBe(true);
    expect(await violations(page)).toEqual([]);

    await fill("4000 0000 0000 0002");
    await expect(card.getByText("Cartão Recusado")).toBeVisible();
    await expect(card.getByText("Nada foi cobrado. A mensalidade continua em aberto.")).toBeVisible();
    await expect(card.getByText(/^O banco do cartão final 0002 não autorizou\./)).toBeVisible();
    await expect(card).not.toContainText(/taxa|parcela|boleto|débito automático|whatsapp/i);
    expect(await noOverflow(page)).toBe(true);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      expect(await violations(page)).toEqual([]);
    }

    await card.getByRole("button", { name: "Tentar outro cartão" }).click();
    await expect(card.getByRole("textbox", { name: /^Número do cartão/ })).toHaveValue("");
    await fill("4242 4242 4242 4242");
    await expect(card.getByText("Pagamento Confirmado")).toBeVisible();
    // Issue 102 (CA10): meio, data e hora no fuso da unidade, referência e o recibo de cada cobrança para baixar.
    const done = card.getByRole("status").filter({ hasText: "Pagamento Confirmado" });
    await expect(done).toContainText("Cartão de crédito");
    await expect(done).toContainText("08/12/2026 09h00");
    await expect(done).toContainText(/Mensalidade de Judô/);
    await expect(done.getByRole("link", { name: /^Baixar Recibo Nº \d+$/ })).toHaveAttribute("href", /^\/api\/v1\/portal\/receipts\/RC-MOCK-/);
    await expect(card).not.toContainText(/taxa|boleto|débito automático|whatsapp/i);
    expect(await noOverflow(page)).toBe(true);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      expect(await violations(page)).toEqual([]);
    }
    expect(sent.filter((r) => /4000\s?0000\s?0000\s?0002|4242\s?4242\s?4242\s?4242|Fulano/.test(r))).toEqual([]);
    expect(sent.some((r) => r.includes("/portal/payments") && r.includes("sim-card-0002-"))).toBe(true);
  });

  test("@critical link do e-mail com sessão: a cobrança aberta abre Pagar com o aluno dela; fechar tira o link do endereço", async ({ page }) => {
    await login(page, "familia@exemplo.com");
    await connectCentro(page);
    await go(page, `/portal/financeiro?cobranca=${SECOND_CHARGE}`);
    const dialog = page.getByRole("dialog", { name: "Pagar" });
    await expect(dialog.getByRole("button", { name: /^Gerar Pix de R\$\s50,00$/ })).toBeVisible();
    await expect(page).toHaveURL(/aluno=/);
    expect(await noOverflow(page)).toBe(true);
    await dialog.getByRole("button", { name: "Cancelar" }).click();
    await expect(dialog).toBeHidden();
    await expect(page).not.toHaveURL(/cobranca=/);
    await expect(page.getByRole("region", { name: "Em Aberto" }).getByText("Mensalidade de Judô", { exact: true })).toBeVisible();
  });

  test("link do e-mail sem sessão: pede o login e volta para a cobrança; com o online fora cai no Pix na chave", async ({ page }) => {
    await page.goto(`/portal/financeiro?cobranca=${SECOND_CHARGE}`);
    await expect(page).toHaveURL(/\/entrar\?next=/);
    await page.getByLabel("E-mail").fill("familia@exemplo.com");
    await page.getByLabel("Senha").fill("segredo123");
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page).toHaveURL(new RegExp(`cobranca=${SECOND_CHARGE}`));
    const dialog = page.getByRole("dialog", { name: "Pix na Chave da Unidade" });
    await expect(dialog.getByText(/R\$\s50,00/).first()).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });
});
