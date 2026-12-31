import { pickReason } from "@/test/reason";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { setScenarios } from "@/mocks/handlers";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { gate } from "@/test/gate";
import { setDevicePrefersDark } from "@/test/device";
import { currentLocation, history, LocationProbe } from "@/test/location";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { ChargeDetail, ChargeRow } from "./types";

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
const row = (over: Partial<ChargeRow> = {}): ChargeRow => ({
  id: "c1", student: { id: "s1", name: "Ana Souza", photoUrl: null }, unit: { id: "u1", name: "Centro" }, type: "MONTHLY", modality: { id: "m1", name: "Jiu-Jitsu" },
  referenceMonth: "2026-03-01", description: null, amountCents: 12000, dueOn: "2026-03-05", status: "OVERDUE", payment: null, daysLate: null, ...over,
});
const detail = (over: Partial<ChargeDetail> = {}): ChargeDetail => ({
  charge: row(), createdOn: "2026-02-20", toleranceDays: 5,
  composition: { plan: { id: "p1", name: "Plano Mensal" }, planCents: 15000, benefitType: "PERCENT", benefitCents: 3000, amountCents: 12000, periodStart: null, periodEnd: null, proratedDays: 0, proratedCents: 0 },
  payer: { id: "s1", name: "Ana Souza", kind: "STUDENT", email: "ana@example.test" }, origin: null, replacedBy: [], reason: null, reasonText: null, canceledAt: null, canceledBy: null, renegotiatedBy: null, renegotiatedAt: null, payments: [], refunds: [], reminders: [],
  actions: { cancel: true, renegotiate: true, registerPayment: false, refund: false }, ...over,
});
const paidDetail = detail({
  charge: row({ status: "PAID", payment: { method: "CASH", paidAt: "2026-03-04T15:00:00Z", amountCents: 12000 } }),
  payments: [{ id: "p1", amountCents: 12000, method: "CASH", origin: "MANAGEMENT", paidAt: "2026-03-04T15:00:00Z", registeredBy: { id: "a", name: "Bia Admin" }, observation: "No balcão", status: "CONFIRMED", receipt: { number: 7, code: "ABC123", suffix: "", canceled: false }, refundedCents: 0 }],
  actions: { cancel: false, renegotiate: false, registerPayment: false, refund: false },
});

let posts: { url: string; body: unknown }[];
let listCalls: number;

function setup(opts: { entry?: string; role?: string; detail?: () => Response | Promise<Response>; post?: (url: string) => Response | Promise<Response> } = {}) {
  posts = [];
  listCalls = 0;
  const role = opts.role ?? "COORDINATOR";
  const mutate = async ({ request }: { request: Request }) => {
    const url = new URL(request.url).pathname;
    posts.push({ url, body: await request.json() });
    return opts.post ? opts.post(url) : HttpResponse.json(url.endsWith("reminders") ? { results: [{ chargeId: "c1", result: "SENT" }] } : url.endsWith("renegotiate") ? [row({ id: "n1", type: "INSTALLMENT", status: "PENDING" })] : detail());
  };
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/units/current", () => new HttpResponse(null, { status: 404 })),
    http.get("/api/v1/age-ranges", () => HttpResponse.json({ canManage: false, items: [] })),
    http.get("/api/v1/modalities", () => HttpResponse.json([])),
    http.get("/api/v1/classes", () => HttpResponse.json({ items: [], page: 1, size: 100, total: 0 })),
    http.get("/api/v1/charges", () => {
      listCalls++;
      return HttpResponse.json({ items: [row()], page: 1, size: 25, total: 1, counts: { overdue: 1, dueToday: 0, inReview: 0, paidMonth: 0 }, totals: { count: 1, amountCents: 12000 } });
    }),
    http.get("/api/v1/charges/c1", () => (opts.detail ? opts.detail() : HttpResponse.json(detail()))),
    http.post("/api/v1/charges/c1/cancel", mutate),
    http.post("/api/v1/charges/renegotiate", mutate),
    http.post("/api/v1/charges/reminders", mutate),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[opts.entry ?? "/cobrancas"]}>
        <LocationProbe />
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

// RNF-59 (D3 da issue 788): com a janela aberta a gaveta sai; ao fechar a janela, a gaveta volta (outro nó no DOM).
const drawerBack = async () => {
  await waitFor(() => expect(screen.getAllByRole("dialog")).toHaveLength(1));
  return screen.getByRole("dialog");
};

// R7: a ação visível é o botão do rodapé; as outras ficam no "⋯" "Ações de <cobrança>".
async function doAction(user: ReturnType<typeof userEvent.setup>, panel: HTMLElement | Promise<HTMLElement>, name: RegExp) {
  const p = await panel;
  await waitFor(() => expect(within(p).queryAllByRole("button", { name: /^(Ações de |Registrar|Renegociar|Estornar|Cancelar Cobr)/ }).length).toBeGreaterThan(0));
  const direct = within(p).queryByRole("button", { name });
  if (direct) return user.click(direct);
  await user.click(within(p).getByRole("button", { name: /^Ações de / }));
  await user.click(await screen.findByRole("menuitem", { name }));
}

async function openPanel(user = userEvent.setup()) {
  await user.click((await screen.findAllByRole("button", { name: /Abrir cobrança de Ana Souza/i }))[0]);
  return screen.findByRole("dialog");
}

// Issue 652 (D4): o recibo é baixado pelo fetch com a sessão; o jsdom não tem createObjectURL nem baixa arquivo, então os dois são observados.
function watchDownloads() {
  const files: { name: string; blob: Blob }[] = [];
  const blobs = new Map<string, Blob>();
  URL.createObjectURL = vi.fn((b: Blob) => {
    const url = `blob:${blobs.size}`;
    blobs.set(url, b);
    return url;
  });
  URL.revokeObjectURL = vi.fn();
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    if (this.download) files.push({ name: this.download, blob: blobs.get(this.getAttribute("href")!)! });
  });
  return { files, restore: () => click.mockRestore() };
}

const sectionTitles = (panel: HTMLElement) => within(panel).getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
const SECTIONS = ["Composição", "Pagamentos e Recibos", "Avisos Enviados", "Origem e Histórico"];

describe("ChargePanel (RF-COB-02)", () => {
  it.each([
    ["mensalidade aberta", detail()],
    ["avulsa", detail({ charge: row({ type: "ONE_OFF", modality: null, referenceMonth: null, description: "Kimono" }), composition: { plan: null, planCents: 0, benefitType: null, benefitCents: 0, amountCents: 12000, periodStart: null, periodEnd: null, proratedDays: 0, proratedCents: 0 } })],
    ["parcela", detail({ charge: row({ type: "INSTALLMENT", status: "PENDING" }), origin: { id: "o0", type: "MONTHLY", referenceMonth: "2026-02-01", dueOn: "2026-02-05", amountCents: 12000, status: "RENEGOTIATED" } })],
    ["paga", paidDetail],
    ["cancelada", detail({ charge: row({ status: "CANCELED" }), canceledAt: "2026-03-10T15:00:00Z", canceledBy: { id: "a", name: "Ana" }, reason: null, reasonText: "Lançada em duplicidade" })],
  ])("#652 CA4: %s mostra as quatro seções sempre na mesma ordem", async (_name, d) => {
    setup({ detail: () => HttpResponse.json(d) });
    const panel = await openPanel();
    await within(panel).findByText("Origem e Histórico");
    expect(sectionTitles(panel)).toEqual(SECTIONS);
  });

  it("#1269: a cobrança só de dias mostra os dias e o período, sem a linha do mês inteiro", async () => {
    setup({
      detail: () =>
        HttpResponse.json(detail({ composition: { plan: { id: "p1", name: "Plano Mensal" }, planCents: 16000, benefitType: null, benefitCents: 0, amountCents: 3733, periodStart: "2027-04-05", periodEnd: "2027-04-12", proratedDays: 7, proratedCents: 3733 } })),
    });
    const panel = await openPanel();
    const table = await within(panel).findByRole("table", { name: "Composição" });
    expect(table).toHaveTextContent(/Dias até o vencimento \(7\)/);
    expect(table).not.toHaveTextContent(/160,00/);
    expect(within(panel).getByText("Período: 05/04 a 11/04")).toBeInTheDocument();
  });

  it("#652 CA5: o histórico abre com quem criou e quando; a cancelada traz quem, quando e o motivo", async () => {
    setup({
      detail: () =>
        HttpResponse.json(detail({ charge: row({ type: "ONE_OFF", status: "CANCELED", createdBy: { id: "a", name: "Ana" } }), createdOn: "2026-03-01", canceledAt: "2026-03-10T15:00:00Z", canceledBy: { id: "a", name: "Ana" }, reason: null, reasonText: "Lançada em duplicidade" })),
    });
    const panel = await openPanel();
    expect(await within(panel).findByText("Criada por Ana em 01/03/2026")).toBeInTheDocument();
    expect(within(panel).getByText("Cancelado por Ana em 10/03/2026 12h00 · motivo: Lançada em duplicidade")).toBeInTheDocument();
    expect(within(panel).queryByText("Criado por Ana")).toBeNull();
  });

  it("#652 CA6: o número do recibo baixa recibo-7.pdf com o PDF da rota com sessão", async () => {
    const dl = watchDownloads();
    try {
      server.use(http.get("/api/v1/receipts/ABC123/pdf", () => new HttpResponse("%PDF-1.4\n%%EOF\n", { headers: { "Content-Type": "application/pdf" } })));
      setup({ detail: () => HttpResponse.json(paidDetail) });
      const user = userEvent.setup();
      const panel = await openPanel(user);
      await user.click(await within(panel).findByRole("button", { name: /^Nº 0007$/i }));
      await waitFor(() => expect(dl.files).toHaveLength(1));
      expect(dl.files[0].name).toBe("recibo-7.pdf");
      expect(await dl.files[0].blob.text()).toMatch(/^%PDF/);
    } finally {
      dl.restore();
    }
  });

  it.each([404, 500])("#652 CA7: a rota do PDF responde %i: aviso de erro e nenhum arquivo", async (status) => {
    const dl = watchDownloads();
    try {
      server.use(http.get("/api/v1/receipts/ABC123/pdf", () => HttpResponse.json({ code: "X" }, { status })));
      setup({ detail: () => HttpResponse.json(paidDetail) });
      const user = userEvent.setup();
      const panel = await openPanel(user);
      await user.click(await within(panel).findByRole("button", { name: /^Nº 0007$/i }));
      expect(await screen.findByText("Não foi possível baixar o recibo. Tente de novo.")).toBeInTheDocument();
      expect(dl.files).toHaveLength(0);
    } finally {
      dl.restore();
    }
  });

  it("#676 CA3, CA5: abrir e fechar mantém o filtro, sem nova listagem; voltar fecha o painel e a lista continua", async () => {
    const user = userEvent.setup();
    setup({ entry: "/cobrancas?quick=OVERDUE" });
    await screen.findAllByRole("button", { name: /Abrir cobrança de Ana Souza/i });
    const before = listCalls;
    await openPanel(user);
    expect(currentLocation()).toMatchObject({ pathname: "/cobrancas/c1", search: "?quick=OVERDUE" });
    await user.click(await screen.findByRole("button", { name: /^Fechar$/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(currentLocation()).toMatchObject({ pathname: "/cobrancas", search: "?quick=OVERDUE" });
    await openPanel(user);
    act(() => history(-1));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getAllByRole("button", { name: /Abrir cobrança de Ana Souza/i })[0]).toBeInTheDocument();
    expect(listCalls).toBe(before);
  });

  it("#676 CA6: o endereço antigo ?cobranca= chega a /cobrancas/<id>, mantendo os demais parâmetros", async () => {
    setup({ entry: "/cobrancas?cobranca=c1&status=OVERDUE" });
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(currentLocation()).toMatchObject({ pathname: "/cobrancas/c1", search: "?status=OVERDUE" });
  });

  it("CA15: abre pela lista, vai para o endereço e mostra os blocos, Cancelar e Renegociar; o que o servidor não libera não aparece", async () => {
    setup();
    const panel = await openPanel();
    expect(currentLocation().pathname).toBe("/cobrancas/c1");
    expect(await within(panel).findByText("Plano Mensal")).toBeInTheDocument();
    expect(within(panel).getByText("R$ 150,00")).toBeInTheDocument();
    expect(within(panel).getByText("− R$ 30,00")).toBeInTheDocument();
    expect(within(panel).getByText(/Vencimento 05\/03\/2026 · gerada em 20\/02\/2026/)).toBeInTheDocument();
    expect(within(panel).queryByText(/a composição não muda/)).toBeNull();
    expect(within(panel).getByText("Nenhum Pagamento Registrado")).toBeInTheDocument();
    expect(within(panel).getByText("Nenhum Aviso Enviado")).toBeInTheDocument();
    // Renegociar é a primeira ação liberada que não destrói; Cancelar fica por último no "⋯", em vermelho.
    expect(within(panel).getByRole("button", { name: /^Renegociar$/i })).toBeEnabled();
    await userEvent.click(within(panel).getByRole("button", { name: /^Ações de / }));
    const items = screen.getAllByRole("menuitem");
    expect(items.map((i) => i.textContent)).toEqual(["Cancelar cobrança"]);
    expect(items[0]).toHaveClass("text-danger-foreground");
    expect(within(panel).queryByRole("button", { name: /^Registrar Pagamento$/i })).toBeNull();
    expect(within(panel).queryByRole("button", { name: /^Enviar Lembrete/i })).toBeNull();
    for (const b of within(panel).getAllByRole("button")) expect(b).toBeEnabled();
    expect(within(panel).queryByRole("button", { name: /^Estornar$/i })).toBeNull();
    expect(within(panel).getByRole("heading", { name: /^Composição$/i })).toBeInTheDocument();
  });

  it("CA4/CA5 (#895): pendente tem Registrar Pagamento visível e o ⋯ com renegociar e, por último, cancelar; tudo numa linha só", async () => {
    setup({ detail: () => HttpResponse.json(detail({ actions: { cancel: true, renegotiate: true, registerPayment: true, refund: false } })) });
    const user = userEvent.setup();
    const panel = await openPanel(user);
    const pay = await within(panel).findByRole("button", { name: /^Registrar Pagamento$/i });
    const footer = pay.closest(".border-t") as HTMLElement;
    expect(footer).toHaveClass("flex-nowrap");
    expect(within(footer).getAllByRole("button")).toHaveLength(2);
    expect(within(footer).getAllByRole("button")[0]).toBe(pay);
    await user.click(within(footer).getByRole("button", { name: /^Ações de / }));
    const items = screen.getAllByRole("menuitem");
    expect(items.map((i) => i.textContent)).toEqual(["Renegociar", "Cancelar cobrança"]);
    expect(items[1]).toHaveClass("text-danger-foreground");
    await user.click(items[1]);
    expect(await screen.findByRole("dialog", { name: /^Cancelar Cobrança$/i })).toBeInTheDocument();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("CA4 (#895): paga com estorno liberado: só o ⋯ com Estornar, sem Registrar Pagamento", async () => {
    setup({ detail: () => HttpResponse.json({ ...paidDetail, actions: { ...paidDetail.actions, refund: true } }) });
    const panel = await openPanel();
    await userEvent.click(await within(panel).findByRole("button", { name: /^Ações de / }));
    expect(screen.getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Estornar"]);
    expect(within(panel).queryByRole("button", { name: /^Registrar Pagamento$/i })).toBeNull();
  });

  it("914 CA1: Renegociar leva à tela dentro da moldura, sem gaveta nem janela", async () => {
    setup();
    const panel = await openPanel();
    await userEvent.click(await within(panel).findByRole("button", { name: /^Renegociar$/i }));
    expect(await screen.findByRole("heading", { name: "Renegociar", level: 1 })).toBeInTheDocument();
    expect(currentLocation().pathname).toBe("/cobrancas/c1/renegociar");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("913 CA9: o nome do aluno na gaveta leva à ficha", async () => {
    setup();
    const panel = await openPanel();
    await userEvent.click(await within(panel).findByRole("link", { name: "Ana Souza" }));
    await waitFor(() => expect(currentLocation().pathname).toBe("/alunos/s1"));
  });

  it("CA1/CA15: cobrança paga mostra pagamento com recibo e não oferece Cancelar nem Renegociar", async () => {
    setup({ detail: () => HttpResponse.json(paidDetail) });
    const panel = await openPanel();
    const line = within(await within(panel).findByRole("row", { name: /Dinheiro/ }));
    expect(line.getByText("R$ 120,00")).toBeInTheDocument();
    expect(line.getByText("Criado por Bia Admin")).toBeInTheDocument();
    expect(line.getByText(/No balcão/)).toBeInTheDocument();
    expect(line.getByRole("button", { name: /^Nº 0007$/i })).toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: /^Cancelar Cobrança$/i })).toBeNull();
    expect(within(panel).queryByRole("button", { name: /^Renegociar$/i })).toBeNull();
    expect(within(panel).queryByRole("button", { name: /^Estornar$/i })).toBeNull();
  });

  it("RF-PAG-08 CA1: paga com estorno liberado mostra Estornar, que abre a janela, e Esc a fecha", async () => {
    setup({ detail: () => HttpResponse.json({ ...paidDetail, actions: { ...paidDetail.actions, refund: true } }) });
    const panel = await openPanel();
    const user = userEvent.setup();
    await doAction(user, panel, /^Estornar$/i);
    expect(await screen.findByRole("dialog", { name: "Estornar" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Estornar" })).toBeNull());
  });

  it("#1187 CA11: o estorno feito no provedor e o do banco têm linha própria, sem pessoa nem motivo", async () => {
    const system = { reason: null, reasonText: null, refundedBy: null };
    setup({
      detail: () =>
        HttpResponse.json({
          ...paidDetail,
          refunds: [
            { ...system, amountCents: 5000, kind: "PARTIAL", origin: "PROVIDER", refundedAt: "2026-03-06T15:00:00Z" },
            { ...system, amountCents: 7000, kind: "TOTAL", origin: "PROVIDER", refundedAt: "2026-03-07T15:00:00Z" },
            { ...system, amountCents: 7000, kind: "TOTAL", origin: "CHARGEBACK", refundedAt: "2026-03-08T15:00:00Z" },
          ],
        }),
    });
    const panel = await openPanel();
    expect(await within(panel).findByText("Estorno parcial de R$ 50,00 feito no provedor de pagamento em 06/03/2026 12h00")).toBeInTheDocument();
    expect(within(panel).getByText("Estorno total de R$ 70,00 feito no provedor de pagamento em 07/03/2026 12h00")).toBeInTheDocument();
    expect(within(panel).getByText("Estorno pelo banco (contestação aceita) de R$ 70,00 em 08/03/2026 12h00")).toBeInTheDocument();
    expect(panel.textContent).not.toMatch(/motivo:/);
  });

  it("RF-PAG-08 CA12: os estornos entram no histórico e o recibo traz sufixo e Cancelado", async () => {
    const refunded = {
      ...paidDetail,
      charge: row({ status: "REFUNDED" }),
      payments: [{ ...paidDetail.payments[0], status: "REFUNDED" as const, refundedCents: 12000, receipt: { number: 153, code: "ABC123", suffix: "A", canceled: true } }],
      refunds: [
        { amountCents: 5000, kind: "PARTIAL" as const, origin: "MANAGEMENT" as const, reason: "STUDENT_REQUEST", reasonText: null, refundedAt: "2026-03-06T15:00:00Z", refundedBy: { id: "a", name: "Bia Admin" } },
        { amountCents: 7000, kind: "TOTAL" as const, origin: "MANAGEMENT" as const, reason: "OTHER", reasonText: "Mudou de cidade", refundedAt: "2026-03-07T15:00:00Z", refundedBy: { id: "a", name: "Bia Admin" } },
      ],
    };
    setup({ detail: () => HttpResponse.json(refunded) });
    const again = await openPanel();
    expect(await within(again).findByText("Estorno parcial de R$ 50,00 por Bia Admin em 06/03/2026 12h00 · motivo: Pedido do Aluno")).toBeInTheDocument();
    expect(within(again).getByText("Estorno total de R$ 70,00 por Bia Admin em 07/03/2026 12h00 · motivo: Mudou de cidade")).toBeInTheDocument();
    const line = within(within(again).getByRole("row", { name: /Dinheiro/ }));
    expect(line.getByRole("button", { name: /^Nº 0153-A$/i })).toBeInTheDocument();
    expect(line.getByText("Cancelado")).toBeInTheDocument();
    expect(within(again).queryByRole("button", { name: /^Estornar$/i })).toBeNull();
  });

  it("CA2: mostra a origem da parcela e as cobranças que substituíram a original, com o motivo e quem cancelou", async () => {
    const ref = { id: "n1", type: "INSTALLMENT" as const, referenceMonth: "2026-03-01", dueOn: "2026-04-05", amountCents: 6000, status: "OPEN" as const };
    setup({
      detail: () =>
        HttpResponse.json(detail({ charge: row({ status: "RENEGOTIATED" }), replacedBy: [ref], origin: { ...ref, id: "o0", type: "MONTHLY" }, reason: null, reasonText: "Acordo", canceledAt: "2026-03-10T15:00:00Z", canceledBy: { id: "a", name: "Bia" }, renegotiatedBy: { id: "c", name: "Carla" }, renegotiatedAt: "2026-03-09T15:00:00Z", actions: { cancel: false, renegotiate: false, registerPayment: false, refund: false } })),
    });
    const panel = await openPanel();
    expect(await within(panel).findByText("Substituída por:")).toBeInTheDocument();
    expect(within(panel).getByText("Substitui a cobrança:")).toBeInTheDocument();
    expect(within(panel).getByText(/^Parcela · R\$ 60,00 · vence em 05\/04\/2026 · em aberto$/i)).toBeInTheDocument();
    expect(within(panel).queryByText(/^Motivo: Acordo$/i)).toBeNull();
    expect(within(panel).getByText(/^Cancelado por Bia em 10\/03\/2026 12h00 · motivo: Acordo$/i)).toBeInTheDocument();
    expect(within(panel).getByText("Renegociado por Carla em 09/03/2026 12h00 · motivo: Acordo")).toBeInTheDocument();
    expect(within(panel).getByText("Criada por Sistema em 20/02/2026")).toBeInTheDocument();
  });

  it("CA20: erro 500 pede nova tentativa, 403 mostra sem permissão e 404 mostra não encontrada", async () => {
    const user = userEvent.setup();
    let fail = true;
    const loading = gate();
    setup({ detail: async () => (await loading.opened, fail ? HttpResponse.json({ code: "X" }, { status: 500 }) : HttpResponse.json(detail())) });
    const panel = await openPanel(user);
    expect(within(panel).getByText("Carregando…")).toBeInTheDocument();
    loading.release();
    const retry = await within(panel).findByRole("button", { name: /^Tentar de Novo$/i });
    fail = false;
    await user.click(retry);
    expect(await within(panel).findByText("Plano Mensal")).toBeInTheDocument();
  });

  it("CA20: 403 e 404 do servidor", async () => {
    setup({ detail: () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }) });
    expect(await within(await openPanel()).findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("CA20: 404 mostra cobrança não encontrada", async () => {
    setup({ detail: () => HttpResponse.json({ code: "NOT_FOUND" }, { status: 404 }) });
    expect(await within(await openPanel()).findByText("Cobrança não encontrada.")).toBeInTheDocument();
  });

  it("fechar o painel limpa o endereço", async () => {
    const user = userEvent.setup();
    setup();
    const panel = await openPanel(user);
    await user.click(within(panel).getByRole("button", { name: /^Fechar$/i }));
    await waitFor(() => expect(currentLocation().search).toBe(""));
  });

  it("CA16: Cancelar só confirma com motivo, envia o motivo sem espaços, fecha e recarrega a lista e o painel", async () => {
    const user = userEvent.setup();
    setup();
    const panel = await openPanel(user);
    await doAction(user, panel, /^Cancelar Cobrança$/i);
    const dialog = await screen.findByRole("dialog", { name: /^Cancelar Cobrança$/i });
    const confirm = within(dialog).getByRole("button", { name: /^Cancelar Cobrança$/i });
    expect(confirm).toBeDisabled();
    await pickReason(user, within(dialog), "OTHER", "  Mudou de cidade ");
    expect(within(dialog).getByText("18/200")).toBeInTheDocument();
    const before = listCalls;
    await user.click(confirm);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /^Cancelar Cobrança$/i })).toBeNull());
    expect(posts).toEqual([{ url: "/api/v1/charges/c1/cancel", body: { reason: "OTHER", reasonText: "Mudou de cidade" } }]);
    await waitFor(() => expect(listCalls).toBeGreaterThan(before));
  });

  it("CA5 (#461): a janela mostra o bloco da cobrança, a nota do canvas e Voltar fecha sem cancelar", async () => {
    const user = userEvent.setup();
    setup();
    const panel = await openPanel(user);
    await doAction(user, panel, /^Cancelar Cobrança$/i);
    const dialog = await screen.findByRole("dialog", { name: /^Cancelar Cobrança$/i });
    expect(within(dialog).getByText(/^Cobrança$/i)).toHaveClass("uppercase");
    expect(within(dialog).getByText(/vence \d{2}\/\d{2}\/\d{4}/)).toBeInTheDocument();
    expect(within(dialog).getByText(/A cobrança sai do portal e fica no relatório/)).toBeInTheDocument();
    expect(within(dialog).getByRole("combobox", { name: /^Motivo$/i })).toHaveAttribute("aria-required", "true");
    await user.click(within(dialog).getByRole("button", { name: /^Voltar$/i }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /^Cancelar Cobrança$/i })).toBeNull());
    expect(posts).toEqual([]);
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA8 (#461): a janela Cancelar Cobrança não tem violações no axe no tema %s", async (_n, dark) => {
    const user = userEvent.setup();
    setDevicePrefersDark(dark);
    setup();
    const panel = await openPanel(user);
    await doAction(user, panel, /^Cancelar Cobrança$/i);
    await screen.findByRole("dialog", { name: /^Cancelar Cobrança$/i });
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it("CA16: o 400 aparece junto do campo e o 409 mostra a mensagem de cobrança já alterada; a janela segue aberta", async () => {
    const user = userEvent.setup();
    let status = 400;
    setup({ post: () => HttpResponse.json(status === 400 ? { code: "VALIDATION_ERROR", fields: [{ field: "reasonText", message: "de 3 a 200 caracteres" }] } : { code: "CONFLICT", fields: [] }, { status }) });
    const panel = await openPanel(user);
    await doAction(user, panel, /^Cancelar Cobrança$/i);
    const dialog = await screen.findByRole("dialog", { name: /^Cancelar Cobrança$/i });
    await pickReason(user, within(dialog), "OTHER", "xyz");
    await user.click(within(dialog).getByRole("button", { name: /^Cancelar Cobrança$/i }));
    expect(await within(dialog).findByText("De 3 a 200 caracteres.")).toBeInTheDocument();
    status = 409;
    await user.click(within(dialog).getByRole("button", { name: /^Cancelar Cobrança$/i }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("já foi alterada por outra pessoa");
    status = 500;
    await user.click(within(dialog).getByRole("button", { name: /^Cancelar Cobrança$/i }));
    await waitFor(() => expect(within(dialog).getByRole("alert")).toHaveTextContent("Nada foi salvo"));
    status = 404;
  });

  it("CA20: a 360 px o painel e as janelas passam no axe nos dois temas", async () => {
    const user = userEvent.setup();
    for (const dark of [false, true]) {
      setDevicePrefersDark(dark);
      window.innerWidth = 360;
      const { unmount } = setup();
      const panel = await openPanel(user);
      await within(panel).findByText("Plano Mensal");
      expect(await axeViolations(panel)).toEqual([]);
      await doAction(user, panel, /^Cancelar Cobrança$/i);
      expect(await axeViolations(await screen.findByRole("dialog", { name: /^Cancelar Cobrança$/i }))).toEqual([]);
      unmount();
    }
  });

  it("CA12/CA13: cobrança aberta habilita Registrar Pagamento; confirma com meio, observação e e-mail; mostra o recibo e recarrega ao fechar", async () => {
    let paid = false;
    setup({ detail: () => HttpResponse.json(paid ? paidDetail : detail({ actions: { ...detail().actions, registerPayment: true } })) });
    server.use(
      http.post("/api/v1/charges/c1/payments", async ({ request }) => {
        posts.push({ url: "payments", body: await request.json() });
        paid = true;
        return HttpResponse.json({ id: "p1", chargeId: "c1", receipt: { number: 7, code: "ABCDEF0123456789" }, receiptEmail: "NO_ADDRESS" }, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    const panel = await openPanel(user);
    const button = await within(panel).findByRole("button", { name: /^Registrar Pagamento$/i });
    expect(button).toBeEnabled();
    await user.click(button);
    const dialog = within(await screen.findByRole("dialog", { name: /^Registrar Pagamento$/i }));
    expect(dialog.getByLabelText("Valor")).toHaveValue("R$ 120,00");
    expect(dialog.getByLabelText("Valor")).toBeDisabled();
    expect(dialog.getByLabelText("Enviar Recibo por E-mail")).toBeChecked();
    expect(dialog.getByText(/Para ana@example.test · recibo da Centro/)).toBeInTheDocument();
    expect(dialog.queryByText(/Lançado por/)).toBeNull();
    await user.click(dialog.getByRole("radio", { name: /^Pix na Chave da Academia$/i }));
    await user.type(dialog.getByLabelText("Observação (Opcional)"), "No balcão");
    expect(dialog.getByText("9 de 200 caracteres")).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: /^Registrar Pagamento$/i }));
    expect(await dialog.findByText(/^Recibo Número 7$/i)).toBeInTheDocument();
    expect(dialog.getByText(/não tem e-mail cadastrado/i)).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: /^Baixar Recibo$/i })).toBeEnabled();
    expect(posts[0].body).toEqual({ method: "PIX_KEY", amountCents: 12000, sendReceipt: true, observation: "No balcão" });
    await user.click(dialog.getAllByRole("button", { name: /^Fechar$/i })[0]);
    const back = await drawerBack();
    expect(await within(back).findByRole("button", { name: /^Nº 0007$/i })).toBeInTheDocument();
    expect(within(back).queryByRole("button", { name: /^Registrar Pagamento$/i })).toBeNull();
  });

  it("R1/CA2: data futura não é enviada; 400, 409 e 422 mostram a mensagem e a janela segue aberta", async () => {
    setup({ detail: () => HttpResponse.json(detail({ actions: { ...detail().actions, registerPayment: true } })) });
    const user = userEvent.setup();
    const panel = await openPanel(user);
    await doAction(user, panel, /^Registrar Pagamento$/i);
    const dialog = within(await screen.findByRole("dialog", { name: /^Registrar Pagamento$/i }));
    fireEvent.change(dialog.getByLabelText("Data do Pagamento"), { target: { value: "2999-01-01" } });
    await user.click(dialog.getByRole("button", { name: /^Registrar Pagamento$/i }));
    expect(await dialog.findByRole("alert")).toHaveTextContent(/não pode ser futura/);
    fireEvent.change(dialog.getByLabelText(/^Data do Pagamento$/i), { target: { value: "2026-01-02" } });
    for (const [status, text] of [[400, /Confira a data/], [409, /não pode receber pagamento/], [422, /valor da cobrança mudou/]] as const) {
      server.use(http.post("/api/v1/charges/c1/payments", () => HttpResponse.json({ code: "X", message: "x", changed: false, fields: [], traceId: "t" }, { status })));
      await user.click(dialog.getByRole("button", { name: /^Registrar Pagamento$/i }));
      expect(await dialog.findByText(text)).toBeInTheDocument();
    }
  });

  it("CA16: a janela de pagamento passa no axe nos dois temas", async () => {
    for (const dark of [false, true]) {
      setDevicePrefersDark(dark);
      const { unmount } = setup({ detail: () => HttpResponse.json(detail({ actions: { ...detail().actions, registerPayment: true } })) });
      const user = userEvent.setup();
      const panel = await openPanel(user);
      await doAction(user, panel, /^Registrar Pagamento$/i);
      expect(await axeViolations(await screen.findByRole("dialog", { name: /^Registrar Pagamento$/i }))).toEqual([]);
      unmount();
    }
  });

  it("enviar em branco não envia, Esc fecha cada janela e depois o painel", async () => {
    const user = userEvent.setup();
    setup();
    await openPanel(user);
    for (const [button, title] of [["Cancelar Cobrança", "Cancelar Cobrança"]] as const) {
      await doAction(user, drawerBack(), new RegExp(`^${button}$`, "i"));
      const dialog = await screen.findByRole("dialog", { name: title });
      expect(screen.getAllByRole("dialog")).toHaveLength(1);
      fireEvent.submit(dialog.querySelector("form")!);
      expect(posts).toHaveLength(0);
      await user.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("dialog", { name: title })).toBeNull());
    }
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(currentLocation().search).toBe("");
  });

  it("913 CA6: os avisos aparecem com data e hora, o mais recente primeiro, e não há Enviar Lembrete", async () => {
    setup({
      detail: () =>
        HttpResponse.json(
          detail({
            reminders: [
              { kind: "SCHEDULED", channel: "EMAIL", status: "SKIPPED", reason: "NO_ADDRESS", createdAt: "2026-03-02T12:00:00Z", sentBy: null },
              { kind: "CHARGE_CREATED", channel: "EMAIL", status: "SENT", reason: null, createdAt: "2026-02-20T12:00:00Z", sentBy: null },
            ],
          }),
        ),
    });
    const panel = await openPanel();
    expect(await within(panel).findByText(/3 dias antes do vencimento · E-mail · Sem e-mail/i)).toBeInTheDocument();
    const items = within(panel).getByText(/Cobrança Nova · E-mail/).closest("ul")!.querySelectorAll("li");
    expect(items[1]).toHaveTextContent(/Cobrança Nova · E-mail\s*20\/02\/2026.*\d{2}h\d{2}/);
    expect(within(panel).queryByRole("button", { name: /^Enviar Lembrete/i })).toBeNull();
  });

  it("#1291: o aviso antigo por SMS continua legível em Avisos Enviados, enviado ou não", async () => {
    setup({
      detail: () =>
        HttpResponse.json(
          detail({
            reminders: [
              { kind: "BLOCK_WARNING", channel: "SMS", status: "SKIPPED", reason: "SMS_LIMIT", createdAt: "2026-03-03T12:00:00Z", sentBy: null },
              { kind: "BLOCK_WARNING", channel: "SMS", status: "SKIPPED", reason: "NO_PHONE", createdAt: "2026-03-02T12:00:00Z", sentBy: null },
              { kind: "BLOCK_WARNING", channel: "SMS", status: "SENT", reason: null, createdAt: "2026-03-01T12:00:00Z", sentBy: null },
            ],
          }),
        ),
    });
    const panel = await openPanel();
    const items = (await within(panel).findAllByText(/ · SMS/)).map((e) => e.textContent);
    expect(items).toHaveLength(3);
    expect(items[0]).toMatch(/ · SMS · Limite de SMS do Mês$/);
    expect(items[1]).toMatch(/ · SMS · Sem Telefone$/);
    expect(items[2]).toMatch(/ · SMS$/);
  });

  it("913 CA1: a avulsa mostra o item cobrado com o valor, sem benefício nem travessão; sem descrição usa o tipo", async () => {
    for (const [description, label] of [["Kimono da equipe", "Kimono da equipe"], [null, "Avulsa"]] as const) {
      const d = detail({ charge: row({ type: "ONE_OFF", modality: null, referenceMonth: null, description }), composition: { plan: null, planCents: 0, benefitType: null, benefitCents: 0, amountCents: 10000, periodStart: null, periodEnd: null, proratedDays: 0, proratedCents: 0 } });
      setup({ detail: () => HttpResponse.json(d) });
      const table = await within(await openPanel()).findByRole("table", { name: "Composição" });
      expect(within(table).getByRole("row", { name: new RegExp(`^${label} R\\$\\s100,00$`) })).toBeInTheDocument();
      expect(within(table).getAllByRole("row")).toHaveLength(3);
      expect(table).not.toHaveTextContent("—");
      cleanup();
    }
  });

  it("RN-PLA-05: a diferença de reajuste antiga segue com o nome do tipo e pode receber pagamento", async () => {
    setup({ detail: () => HttpResponse.json(detail({ charge: row({ type: "READJUSTMENT_DIFF", status: "PENDING", description: "Diferença de reajuste, referência mar/2026" }), actions: { cancel: true, renegotiate: true, registerPayment: true, refund: false } })) });
    const panel = await openPanel();
    expect(await within(panel).findByText("Diferença de Reajuste")).toBeInTheDocument();
    expect(await within(panel).findByRole("button", { name: /^Registrar Pagamento$/i })).toBeInTheDocument();
  });

  it("CA8 (#895): o resumo da cobrança fica na tela quando os dados recarregam e o valor novo entra no mesmo bloco", async () => {
    const user = userEvent.setup();
    const reload = gate();
    let hold = false;
    let held = 0;
    const first = detail();
    setup({
      detail: async () => {
        if (hold) {
          held++;
          await reload.opened;
        }
        return HttpResponse.json(hold ? { ...first, composition: { ...first.composition, amountCents: 15000 } } : first);
      },
    });
    const panel = await openPanel(user);
    const table = await within(panel).findByRole("table", { name: "Composição" });
    expect(within(table).getAllByText("R$ 120,00")).not.toHaveLength(0);
    await doAction(user, panel, /^Cancelar Cobrança$/i);
    const dialog = await screen.findByRole("dialog", { name: /^Cancelar Cobrança$/i });
    await pickReason(user, within(dialog), "OTHER", "Mudou de cidade");
    hold = true;
    await user.click(within(dialog).getByRole("button", { name: /^Cancelar Cobrança$/i }));
    const back = await drawerBack();
    await waitFor(() => expect(held).toBeGreaterThan(0));
    // recarregando: o bloco segue na tela, sem "Carregando"
    const again = within(back).getByRole("table", { name: "Composição" });
    expect(within(again).getAllByText("R$ 120,00")).not.toHaveLength(0);
    expect(within(back).queryByText(/Carregando/)).toBeNull();
    reload.release();
    await waitFor(() => expect(within(within(back).getByRole("table", { name: "Composição" })).getAllByText("R$ 150,00")).not.toHaveLength(0));
    expect(within(back).queryByText(/Carregando/)).toBeNull();
  });

  it("R13: cobrança em conferência avisa do comprovante e leva à tela de conferência", async () => {
    setup({ detail: () => HttpResponse.json(detail({ charge: row({ status: "IN_REVIEW" }), actions: { cancel: false, renegotiate: false, registerPayment: false, refund: false } })) });
    const panel = await openPanel();
    expect(await within(panel).findByText(/comprovante de Pix aguardando conferência/)).toBeInTheDocument();
    expect(within(panel).getByRole("link", { name: /^Abrir Conferência$/i })).toHaveAttribute("href", "/cobrancas/conferencia");
  });
});

// #1254: sem as rotas trocadas do `setup()`, o painel lê o servidor simulado com cenários, como no `npm run dev`. O `setup.ts` os desliga depois de cada teste.
describe("ChargePanel com o cenário do mock (#1254)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-11T15:00:00Z"));
    setScenarios(true);
  });
  afterEach(() => vi.useRealTimers());

  it("a cobrança cancelada, sem código de motivo, mostra o texto", async () => {
    await fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "ana@exemplo.com", password: "segredo123" }) });
    const list = (await (await fetch("/api/v1/charges?size=100")).json()) as { items: { id: string; status: string }[] };
    const canceled = list.items.find((c) => c.status === "CANCELED")!;
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={[`/cobrancas/${canceled.id}`]}>
          <SessionProvider>
            <App />
          </SessionProvider>
        </MemoryRouter>
      </ThemeProvider>,
    );
    const panel = await screen.findByRole("dialog");
    expect(await within(panel).findByText(/motivo: Cobrança lançada em duplicidade/)).toBeInTheDocument();
  });
});
