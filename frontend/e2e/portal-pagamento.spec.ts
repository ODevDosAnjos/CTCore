import { createRequire } from "node:module";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const violations = async (page: Page) => {
  await page.addScriptTag({ path: axePath });
  return page.evaluate(async () => (await (globalThis as unknown as { axe: { run: () => Promise<{ violations: unknown[] }> } }).axe.run()).violations);
};
const noOverflow = (page: Page) => page.evaluate("document.documentElement.scrollWidth <= window.innerWidth");
// A volta do provedor abre o Financeiro sem o aluno escolhido: volta ao aluno que pagou.
const openChildTwo = (page: Page) => go(page, `/portal/financeiro?aluno=${CHILD_TWO}`);

// Quem paga (no MSW, o responsável financeiro do Filho Dois) toca em Pagar e cai na página do provedor, que no MSW é o simulador.
async function payOnProvider(page: Page) {
  await login(page, "familia@exemplo.com");
  await connectCentro(page);
  await go(page, `/portal/financeiro?aluno=${CHILD_TWO}`);
  await page.getByRole("region", { name: "Em Aberto" }).getByRole("checkbox", { name: /^Selecionar Mensalidade de Judô/ }).check();
  await page.getByRole("button", { name: /^Pagar R\$\s50,00$/ }).click();
  await page.getByRole("dialog", { name: "Pagar" }).getByRole("button", { name: /^Pagar R\$\s50,00$/ }).click();
  await expect(page.getByRole("heading", { name: "Pagamento Simulado" })).toBeVisible();
}

// recarregar perderia a sessão simulada: navega pelo histórico
const go = (page: Page, path: string) => page.evaluate(`history.pushState({}, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`);

async function login(page: Page, email: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill("segredo123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: /^Olá/ })).toBeVisible();
}

const SECOND_CHARGE = "00000000-0000-0000-0000-0000000007c1";
const CHILD_TWO = "00000000-0000-0000-0000-000000000703";

// A Coordenação conecta a unidade Centro ao pagamento online e a família entra de novo (o MSW começa com a unidade não conectada).
async function connectCentro(page: Page, email = "familia@exemplo.com") {
  await page.evaluate(async (back) => {
    const post = (path: string, body?: unknown) => fetch(`/api/v1${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    await post("/auth/login", { email: "ana@exemplo.com", password: "segredo123" });
    const r = await post("/payment-accounts", { nickname: "Matriz" });
    if (!r.ok) throw new Error(`conexão do caso: ${r.status}`);
    await post("/auth/login", { email: back, password: "segredo123" });
  }, email);
}

// RF-PAG-02, RN-COB-21 (issue 98): janela "Pagar" do portal a 360 px, nos dois temas, e o link "Pagar agora" do e-mail.
test.describe("pagamento pelo portal a 360 px", () => {
  test.use({ viewport: { width: 360, height: 740 } });

  for (const scheme of ["light", "dark"] as const) {
    test(`@critical Responsável pagando dois filhos: escolhe as duas cobranças, vê o total e os nomes, segue para a página de pagamento e passa no axe (${scheme})`, async ({ page }) => {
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
        ].map((c) => ({ id: c.id, studentId: c.student.id, studentName: c.student.name, type: "MONTHLY", description: null, referenceLabel: c.referenceLabel, referenceMonth: "2026-10", dueOn: "2026-10-10", situation: "DUE_SOON", amountCents: c.amountCents, planCents: c.amountCents, benefitCents: 0, canPay: true, modality: null, unit: centro, boleto: null, paymentUnderReview: false }));
        override({ method: "get", path: "/portal/finance", status: 200, body: { ...base, scope: "FAMILY", familyOpenCents: 14000, open, history: [] } });
        override({
          method: "get",
          path: "/portal/payments/options",
          status: 200,
          body: { online: true, unit: centro, totalCents: 14000, pendingBoleto: null, charges: open.map((c) => ({ chargeId: c.id, studentId: c.studentId, studentName: c.studentName, referenceLabel: c.referenceLabel, dueOn: c.dueOn, amountCents: c.amountCents, paymentUnderReview: false })) },
        });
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
      await expect(dialog.getByRole("radio")).toHaveCount(0);
      await expect(dialog.getByText("Você escolhe o meio de pagamento na página do Mercado Pago.")).toBeVisible();
      await expect(dialog).not.toContainText(/taxa|whatsapp/i);
      await expect(dialog.getByRole("button", { name: /^Pagar R\$\s140,00$/ })).toBeVisible();
      expect(await noOverflow(page)).toBe(true);
      expect(await violations(page)).toEqual([]);
    });
  }

  // Issue 1005 (CA11, CA19): ida e volta pela página do provedor (simulador do MSW), dentro da moldura; a confirmação vem do servidor.
  for (const scheme of ["light", "dark"] as const) {
    test(`@critical paga na página do provedor e volta confirmado, dentro da moldura (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await payOnProvider(page);
      await page.getByRole("radio", { name: "Saldo do Mercado Pago" }).check();
      await page.getByRole("button", { name: "Aprovar" }).click();
      await page.getByRole("link", { name: "Voltar ao Sistema" }).click();

      await expect(page).toHaveURL(/\/portal\/financeiro\?pagamento=.+&resultado=sucesso$/);
      const done = page.getByRole("dialog", { name: "Pagamento" });
      await expect(done.getByText("Pagamento Confirmado")).toBeVisible();
      await expect(done).toContainText("Saldo do Mercado Pago");
      await expect(done.getByRole("link", { name: /^Baixar Recibo Nº \d+$/ })).toHaveAttribute("href", /^\/api\/v1\/portal\/receipts\/RC-MOCK-/);
      expect(await noOverflow(page)).toBe(true);
      expect(await violations(page)).toEqual([]);
      await done.getByRole("button", { name: "Fechar" }).last().click();
      await expect(done).toBeHidden();
      await expect(page.getByRole("navigation", { name: "Portal" })).toHaveCount(1);
      await openChildTwo(page);
      await expect(page.getByRole("region", { name: "Em Aberto" }).getByRole("checkbox", { name: /Mensalidade de Judô/ })).toHaveCount(0);
    });
  }

  test("@critical boleto gerado na página volta como ainda não confirmado, com o aviso na cobrança", async ({ page }) => {
    await payOnProvider(page);
    await page.getByRole("button", { name: "Gerar boleto" }).click();
    await page.getByRole("link", { name: "Voltar ao Sistema" }).click();
    const dialog = page.getByRole("dialog", { name: "Pagamento" });
    await expect(dialog.getByText("Ainda Não Confirmado")).toBeVisible();
    await expect(dialog.getByRole("link", { name: "Abrir boleto" })).toBeVisible();
    expect(await violations(page)).toEqual([]);
    await dialog.getByRole("button", { name: "Fechar" }).last().click();
    await openChildTwo(page);
    await expect(page.getByRole("region", { name: "Em Aberto" }).getByText(/Boleto gerado, aguardando confirmação/)).toBeVisible();
  });

  // Issue 1187: a volta com a cobrança mudada enquanto o link estava aberto. O MSW não deixa a gestão mudá-la, então a situação vem pelo override.
  test("@critical pagamento que não deu baixa volta sem dizer confirmado, dentro da moldura", async ({ page }) => {
    await payOnProvider(page);
    await page.getByRole("button", { name: "Aprovar" }).click();
    const id = await page.getByRole("link", { name: "Voltar ao Sistema" }).getAttribute("href").then((h) => new URL(h!, "http://x").searchParams.get("pagamento"));
    await page.evaluate(async (path) => {
      const body = (await (await fetch(`/api/v1${path}`)).json()) as Record<string, unknown>;
      (globalThis as unknown as { __mswOverride: (spec: unknown) => void }).__mswOverride({ method: "get", path, status: 200, body: { ...body, result: "UNDER_REVIEW", paidAt: null, timezone: null, receipts: [] } });
    }, `/portal/payments/${id}`);
    await page.getByRole("link", { name: "Voltar ao Sistema" }).click();
    const dialog = page.getByRole("dialog", { name: "Pagamento" });
    await expect(dialog.getByText("Pagamento Recebido, Sem Baixa")).toBeVisible();
    await expect(dialog).not.toContainText(/Confirmado|lista do Financeiro/);
    await expect(dialog.getByRole("button", { name: "Tentar de novo" })).toHaveCount(0);
    await expect(page.locator('nav[aria-label="Portal"]')).toHaveCount(1); // atrás da janela, fora da árvore de acessibilidade
    expect(await noOverflow(page)).toBe(true);
    expect(await violations(page)).toEqual([]);
  });

  test("@critical recusado ou abandonado volta como não concluído e nada é baixado", async ({ page }) => {
    await payOnProvider(page);
    await page.getByRole("button", { name: "Recusar" }).click();
    await page.getByRole("link", { name: "Voltar ao Sistema" }).click();
    const dialog = page.getByRole("dialog", { name: "Pagamento" });
    await expect(dialog.getByText("Não Concluído")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Tentar de novo" })).toBeVisible();
    expect(await violations(page)).toEqual([]);
    await dialog.getByRole("button", { name: "Fechar" }).last().click();
    await openChildTwo(page);
    await expect(page.getByRole("region", { name: "Em Aberto" }).getByText("Mensalidade de Judô", { exact: true })).toBeVisible();
  });

  test("@critical link do e-mail com sessão: a cobrança aberta abre Pagar com o aluno dela; fechar tira o link do endereço", async ({ page }) => {
    await login(page, "familia@exemplo.com");
    await connectCentro(page);
    await go(page, `/portal/financeiro?cobranca=${SECOND_CHARGE}`);
    const dialog = page.getByRole("dialog", { name: "Pagar" });
    await expect(dialog.getByRole("button", { name: /^Pagar R\$\s50,00$/ })).toBeVisible();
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
    const dialog = page.getByRole("dialog", { name: "Pix na Chave da Academia" });
    await expect(dialog.getByText(/R\$\s50,00/).first()).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });
});
