import { queryClient } from "@/lib/queryClient";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter, useLocation } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow, setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { FinanceCharge, PortalFinanceData } from "./usePortalFinance";

// FormData e File do jsdom não passam pelo fetch do Node: o envio é trocado por um duplo simples e o resto usa o MSW.
const send = vi.hoisted(() => ({ calls: [] as unknown[][] }));
vi.mock("./usePixProof", async (original) => ({
  ...(await original<typeof import("./usePixProof")>()),
  sendProof: (...args: unknown[]) => {
    send.calls.push(args);
    return Promise.resolve([]);
  },
}));

const session: SessionView = {
  account: { id: "a", email: "x@x.com", name: "Ana Silva" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role: "GUARDIAN", unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
};
const centro = { id: "u1", name: "Centro" };
const norte = { id: "u2", name: "Norte" };
const charge = (over: Partial<FinanceCharge>): FinanceCharge => ({
  id: "c1",
  studentId: "s1",
  studentName: "Ana Souza",
  type: "MONTHLY",
  description: null,
  referenceLabel: "Jiu-Jitsu · 10/2026",
  referenceMonth: "2026-10-01",
  dueOn: "2026-10-05",
  situation: "OVERDUE",
  amountCents: 9000,
  planCents: 10000,
  benefitCents: 1000,
  canPay: true,
  modality: { id: "m1", name: "Jiu-Jitsu" },
  unit: centro,
  boleto: null,
  paymentUnderReview: false,
  ...over,
});
const finance = (over: Partial<PortalFinanceData> = {}): PortalFinanceData => ({
  reduced: false,
  students: [{ id: "s1", name: "Ana Souza", photoUrl: null, self: true, openCents: 21000 }],
  selectedStudentId: "s1",
  scope: "STUDENT",
  year: 2026,
  years: [2026, 2025],
  familyOpenCents: 21000,
  open: [
    charge({}),
    charge({ id: "c2", referenceLabel: "Kimono", type: "ONE_OFF", referenceMonth: null, dueOn: "2026-11-20", situation: "PENDING", amountCents: 3000, planCents: 3000, benefitCents: 0 }),
    charge({ id: "c3", referenceLabel: "Judô · 10/2026", situation: "IN_REVIEW", canPay: false, amountCents: 9000, unit: norte }),
    charge({ id: "c4", referenceLabel: "Seminário", situation: "DUE_SOON", amountCents: 4000, planCents: 4000, benefitCents: 0, unit: norte }),
  ],
  history: [
    { id: "h1", referenceLabel: "Jiu-Jitsu · 03/2026", dueOn: "2026-03-05", amountCents: 12000, status: "PAID", paidAt: "2026-03-04T15:00:00Z", method: "PIX_KEY", receipt: { number: 7, code: "RC-7", suffix: "" } },
    { id: "h2", referenceLabel: "Jiu-Jitsu · 02/2026", dueOn: "2026-02-05", amountCents: 12000, status: "CANCELED", paidAt: null, method: null, receipt: null },
  ],
  ...over,
});
const serve = (data: PortalFinanceData | ((info: { request: Request }) => Response | Promise<Response>)) =>
  server.use(http.get("/api/v1/portal/finance", typeof data === "function" ? data : () => HttpResponse.json(data)));
const batch = {
  pixKey: "pix@alfa.test",
  totalCents: 12000,
  unit: "Centro",
  charges: [
    { chargeId: "c1", studentName: "Ana Souza", amountCents: 9000, dueOn: "2026-10-05" },
    { chargeId: "c2", studentName: "Ana Souza", amountCents: 3000, dueOn: "2026-11-20" },
  ],
};

function Where() {
  const { pathname, search } = useLocation();
  return <span data-testid="where">{pathname + search}</span>;
}
const unit = { name: "Tijuca", address: "Rua Fictícia, 600", phone: "(21) 97000-1200", email: "tijuca@exemplo.example" };
function setup(path = "/portal/financeiro", shell: Record<string, unknown> = {}) {
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session)),
    http.get("/api/v1/portal/term", () => HttpResponse.json([])),
    http.get("/api/v1/portal/students", () => HttpResponse.json([])),
    http.get("/api/v1/portal/shell", () => HttpResponse.json({ organization: { name: "Academia Alfa", logoUrl: null }, reduced: false, unreadAnnouncements: 0, ...shell })),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[path]}>
        <SessionProvider>
          <App />
          <Where />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

describe("PortalFinancePage (RF-POR-05)", () => {
  beforeEach(() => {
    send.calls.length = 0;
  });

  it("#1187: a lista avisa do boleto que não vale mais e do pagamento em conferência, na cobrança de cada um; axe nos dois temas", async () => {
    serve(
      finance({
        open: [
          charge({ boleto: { dueOn: "2026-10-08", url: null, outdated: true } }),
          charge({ id: "c2", referenceLabel: "Kimono", paymentUnderReview: true }),
          charge({ id: "c4", referenceLabel: "Seminário" }),
        ],
      }),
    );
    setup();
    const open = within(await screen.findByRole("region", { name: "Em Aberto" }));
    const notices = open.getAllByRole("alert");
    expect(notices).toHaveLength(2);
    expect(notices[0]).toHaveTextContent(/O boleto com vencimento em 08\/10\/2026 não vale mais/);
    expect(notices[0].previousElementSibling).toHaveTextContent("Jiu-Jitsu · 10/2026");
    expect(notices[1]).toHaveTextContent("Já há um pagamento desta cobrança em conferência com a academia. Fale com ela antes de pagar de novo.");
    expect(notices[1].previousElementSibling).toHaveTextContent("Kimono");
    expect(open.queryByRole("link", { name: "Abrir boleto" })).toBeNull();
    expect(open.getAllByRole("checkbox")).toHaveLength(3);
    for (const dark of [false, true]) {
      setDevicePrefersDark(dark);
      await waitFor(async () => expect(await axeViolations(screen.getByRole("main"))).toEqual([]));
    }
  });

  it("abertas: tabela na ordem do servidor, sem subtítulo, Em conferência sem caixa, sem Pagar por linha nem composição; histórico e débito automático (CA1, CA3)", async () => {
    serve(finance());
    setup();
    const open = within(await screen.findByRole("region", { name: "Em Aberto" }));
    expect(open.queryByText("vencidas primeiro")).not.toBeInTheDocument();
    expect(open.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Seleção", "Cobrança", "Vencimento", "Valor", "Situação"]);
    const rows = open.getAllByRole("row").slice(1);
    expect(rows.map((r) => within(r).getAllByRole("cell")[1].textContent)).toEqual(["Jiu-Jitsu · 10/2026", "Kimono", "Judô · 10/2026", "Seminário"]);
    expect(within(rows[0]).getByText("05/10/2026")).toBeInTheDocument();
    expect(within(rows[0]).getByText("Vencida")).toBeInTheDocument();
    expect(within(rows[2]).getByText("Em Conferência")).toBeInTheDocument();
    expect(within(rows[2]).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(open.getAllByRole("checkbox")).toHaveLength(3);
    expect(open.queryByRole("button", { name: /^Pagar / })).not.toBeInTheDocument();
    expect(open.queryByText("Composição")).not.toBeInTheDocument();

    const history = within(screen.getByRole("region", { name: "Histórico" }));
    expect(history.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Referência", "Vencimento", "Valor Pago", "Pago em", "Meio", "Situação", "Recibo"]);
    expect(history.getByText("04/03/2026")).toBeInTheDocument();
    expect(history.getByText("Pix pela Chave")).toBeInTheDocument();
    expect(history.queryByRole("combobox")).not.toBeInTheDocument();
    expect(history.getByRole("link", { name: "Baixar recibo de Jiu-Jitsu · 03/2026" })).toHaveAttribute("href", "/api/v1/portal/receipts/RC-7/pdf");
    expect(history.getByText("Cancelada")).toBeInTheDocument();

    expect(screen.queryByRole("region", { name: "Débito Automático" })).not.toBeInTheDocument(); // RNF-57
    const receipts = within(screen.getByRole("region", { name: "Recibos por E-mail" }));
    expect(receipts.getByText(/^Chegam em .+ a cada pagamento.$/)).toBeInTheDocument();
  });

  it("abertas: no celular as linhas viram cartões (CA1)", async () => {
    setDeviceNarrow(true);
    try {
      serve(finance());
      setup();
      const open = within(await screen.findByRole("region", { name: "Em Aberto" }));
      expect(open.queryByRole("table")).not.toBeInTheDocument();
      const items = open.getAllByRole("listitem");
      expect(items).toHaveLength(4);
      expect(within(items[0]).getByText("venceu 05/10")).toBeInTheDocument();
      expect(within(items[1]).getByText("vence 20/11")).toBeInTheDocument();
    } finally {
      setDevicePrefersDark(false);
    }
  });

  it("histórico: no celular as linhas são compactas, com Meio · dia, valor e ícone de recibo (CA4)", async () => {
    setDeviceNarrow(true);
    try {
      serve(finance());
      setup();
      const history = within(await screen.findByRole("region", { name: "Histórico" }));
      expect(history.queryByRole("table")).not.toBeInTheDocument();
      const first = history.getAllByRole("listitem")[0];
      expect(within(first).getByText(/^Pix pela chave · 04\/03$/i)).toBeInTheDocument();
      expect(within(first).getByRole("link", { name: /^Baixar recibo de Jiu-Jitsu · 03\/2026$/i })).toBeInTheDocument();
    } finally {
      setDevicePrefersDark(false);
    }
  });

  it("abertas: marcar duas da mesma unidade soma o total, com Pagar R$ X (issue 98) e Enviar comprovante abre a janela; o arquivo único é enviado e a lista relida (CA2)", async () => {
    let reads = 0;
    serve(() => HttpResponse.json((reads++, finance())));
    server.use(http.get("/api/v1/portal/charges/pix-instructions", ({ request }) => (new URL(request.url).searchParams.get("ids") === "c1,c2" ? HttpResponse.json(batch) : HttpResponse.json({}, { status: 404 }))));
    const user = userEvent.setup();
    setup();
    const open = within(await screen.findByRole("region", { name: "Em Aberto" }));
    await user.click(open.getByRole("checkbox", { name: "Selecionar Jiu-Jitsu · 10/2026" }));
    await user.click(open.getByRole("checkbox", { name: "Selecionar Kimono" }));
    expect(open.getByRole("status")).toHaveTextContent("2 selecionadas · R$ 120,00");
    expect(open.getByRole("button", { name: /^Pagar R\$\s120,00$/ })).toBeEnabled();
    await user.click(open.getByRole("button", { name: "Enviar Comprovante de Pix" }));

    const dialog = within(await screen.findByRole("dialog", { name: "Pix na Chave com Comprovante" }));
    expect(await dialog.findByText("pix@alfa.test")).toBeInTheDocument();
    expect(dialog.getByText(/120,00/)).toBeInTheDocument();
    expect(dialog.getAllByRole("listitem")).toHaveLength(2);
    await user.upload(dialog.getByLabelText(/Comprovante \(JPG/), new File(["x"], "comprovante.png", { type: "image/png" }));
    await user.click(dialog.getByRole("button", { name: "Enviar comprovante" }));
    expect(await screen.findByText("Comprovante enviado. A cobrança ficou em conferência.")).toBeInTheDocument();
    expect(send.calls).toEqual([[["c1", "c2"], expect.any(File)]]);
    await waitFor(() => expect(reads).toBe(2));
  });

  it("abertas: unidades diferentes mostram o aviso e desabilitam Enviar comprovante; desmarcar libera (CA2)", async () => {
    serve(finance());
    const user = userEvent.setup();
    setup();
    const open = within(await screen.findByRole("region", { name: "Em Aberto" }));
    await user.click(open.getByRole("checkbox", { name: "Selecionar Jiu-Jitsu · 10/2026" }));
    await user.click(open.getByRole("checkbox", { name: "Selecionar Seminário" }));
    expect(open.getByRole("alert")).toHaveTextContent("Escolha cobranças da mesma unidade para pagar juntas.");
    expect(open.getByRole("button", { name: "Enviar Comprovante de Pix" })).toBeDisabled();
    expect(open.getByRole("button", { name: /^Pagar R\$/ })).toBeDisabled();
    await user.click(open.getByRole("checkbox", { name: "Selecionar Seminário" }));
    expect(open.queryByRole("alert")).not.toBeInTheDocument();
    expect(open.getByRole("button", { name: "Enviar Comprovante de Pix" })).toBeEnabled();
  });

  it("abertas: uma cobrança marcada abre a janela com uma só", async () => {
    serve(finance());
    server.use(http.get("/api/v1/portal/charges/c2/pix-instructions", () => HttpResponse.json({ chargeId: "c2", pixKey: "pix@alfa.test", amountCents: 3000, dueOn: "2026-11-20", unit: "Centro" })));
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole("checkbox", { name: "Selecionar Kimono" }));
    await user.click(screen.getByRole("button", { name: "Enviar Comprovante de Pix" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Pix na Chave com Comprovante" }));
    expect(await dialog.findByText(/30,00/)).toBeInTheDocument();
    expect(dialog.queryByRole("list")).not.toBeInTheDocument();
  });

  it("abertas da família: agrupadas por unidade, cada grupo com o seu resumo (CA5)", async () => {
    const two = [
      { id: "s1", name: "Ana Souza", photoUrl: null, self: true, openCents: 12000 },
      { id: "s2", name: "Davi Souza", photoUrl: null, self: false, openCents: 5000 },
    ];
    serve(finance({ students: two, scope: "FAMILY", familyOpenCents: 17000, history: [], open: [charge({}), charge({ id: "c9", studentId: "s2", studentName: "Davi Souza", referenceLabel: "Judô · 10/2026", unit: norte })] }));
    const user = userEvent.setup();
    setup("/portal/financeiro?visao=familia");
    const open = within(await screen.findByRole("region", { name: "Em Aberto" }));
    const centro = within(open.getByRole("region", { name: "Unidade: Centro" }));
    const north = within(open.getByRole("region", { name: "Unidade: Norte" }));
    expect(centro.getByText("Ana Souza")).toBeInTheDocument();
    expect(north.getByText("Davi Souza")).toBeInTheDocument();
    await user.click(centro.getByRole("checkbox", { name: "Selecionar Jiu-Jitsu · 10/2026 · Ana Souza" }));
    expect(centro.getByRole("status")).toHaveTextContent("1 selecionada · R$ 90,00");
    expect(north.queryByRole("status")).not.toBeInTheDocument();
  });

  it("CA9: seletor de aluno com Toda a família; a visão lista as cobranças com o aluno, sem histórico, e muda ?visao=", async () => {
    const two = [
      { id: "s1", name: "Ana Souza", photoUrl: null, self: true, openCents: 12000 },
      { id: "s2", name: "Davi Souza", photoUrl: null, self: false, openCents: 5000 },
    ];
    const seen: string[] = [];
    serve(({ request }) => {
      const q = new URL(request.url).searchParams;
      seen.push(q.toString());
      if (q.get("scope") === "FAMILY") return HttpResponse.json(finance({ students: two, scope: "FAMILY", familyOpenCents: 17000, history: [], open: [charge({}), charge({ id: "c9", studentId: "s2", studentName: "Davi Souza", referenceLabel: "Judô · 10/2026" })] }));
      return HttpResponse.json(finance({ students: two, selectedStudentId: q.get("studentId") ?? "s1", familyOpenCents: 17000 }));
    });
    const user = userEvent.setup();
    setup();
    const chips = await screen.findByRole("group", { name: "Aluno" });
    expect(within(chips).getAllByRole("button").map((o) => o.textContent)).toEqual(["AS" + "Você", "DS" + "Davi Souza", "Toda a Família"]);
    await user.click(within(chips).getByRole("button", { name: "Toda a Família" }));
    const total = await screen.findByText("R$ 170,00 em aberto"); // uma vez só: findByText falha com duas
    expect(total.closest("header")).toBeNull();
    expect(screen.getByTestId("where")).toHaveTextContent("/portal/financeiro?visao=familia");
    expect(await screen.findByText("Davi Souza", { selector: "span" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Histórico" })).not.toBeInTheDocument();
    expect(seen).toContain("scope=FAMILY");

    await user.click(within(screen.getByRole("group", { name: "Aluno" })).getByRole("button", { name: /Davi Souza/ }));
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/portal/financeiro?aluno=s2"));
    expect(await screen.findByRole("region", { name: "Histórico" })).toBeInTheDocument();
    expect(screen.queryByText("R$ 170,00 em aberto")).not.toBeInTheDocument();
    expect(seen.at(-1)).toBe("studentId=s2");
  });

  it("CA9: trocar o ano refaz o histórico e muda ?aba=", async () => {
    serve(({ request }) => {
      const year = Number(new URL(request.url).searchParams.get("year") ?? 2026);
      return HttpResponse.json(finance({ year, history: year === 2025 ? [] : finance().history }));
    });
    const user = userEvent.setup();
    setup();
    await screen.findByText("Pix pela Chave");
    await user.click(screen.getByRole("tab", { name: "2025" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/portal/financeiro?aba=2025");
    expect(await screen.findByText("Nenhum Histórico Neste Ano")).toBeInTheDocument();
  });

  it("CA11: sem cobranças e sem histórico mostra os dois vazios", async () => {
    serve(finance({ open: [], history: [], years: [] }));
    setup();
    expect(await screen.findByText("Nenhuma Cobrança em Aberto")).toBeInTheDocument();
    expect(screen.getByText("Nenhum Histórico Neste Ano")).toBeInTheDocument();
  });

  it("CA11: carregando, erro com Tentar de novo e sem permissão", async () => {
    let calls = 0;
    serve(() => (calls++ === 0 ? HttpResponse.json({ code: "X", message: "m", fields: [], traceId: "t" }, { status: 500 }) : HttpResponse.json(finance())));
    const user = userEvent.setup();
    const first = setup();
    expect(screen.getByRole("status")).toHaveTextContent("Carregando");
    await user.click(await screen.findByRole("button", { name: "Tentar de Novo" }));
    expect(await screen.findByRole("region", { name: "Em Aberto" })).toBeInTheDocument();
    first.unmount(); queryClient.clear();

    serve(() => HttpResponse.json({ code: "FORBIDDEN", message: "m", fields: [], traceId: "t" }, { status: 403 }));
    setup();
    expect(await screen.findByText("Esta área não está disponível para você")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Voltar ao Início" })).toHaveAttribute("href", "/");
  });

  const reducedHistory = [
    { id: "h1", referenceLabel: "Muay Thai · jul/2026", dueOn: "2026-07-10", amountCents: 16560, status: "PAID" as const, paidAt: "2026-07-15T15:00:00Z", method: "PIX_KEY" as const, receipt: { number: 7, code: "RC-7", suffix: "" } },
    { id: "h2", referenceLabel: "Muay Thai · jun/2026", dueOn: "2026-06-10", amountCents: 16000, status: "CANCELED" as const, paidAt: null, method: null, receipt: null },
  ];

  it("CA3, CA4: reduzido abre com Olá, sem rótulo de unidade, a cobrança, o contato, o histórico só de pagos e a nota; sem débito automático nem recibos por e-mail", async () => {
    serve(finance({ reduced: true, history: reducedHistory }));
    setup("/portal/financeiro", { reduced: true, unit });
    expect(await screen.findByRole("heading", { name: "Olá, Ana", level: 1 })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /^Pagar / })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Em Aberto" })).not.toBeInTheDocument();
    const contact = within(await screen.findByRole("region", { name: "Fale com a Academia" }));
    expect(contact.getByText(/A equipe da Tijuca responde pelo telefone ou e-mail/)).toBeInTheDocument();
    expect(screen.queryByText("Unidade Tijuca")).not.toBeInTheDocument();
    expect(contact.queryByRole("link")).not.toBeInTheDocument();
    expect(contact.getByText("(21) 97000-1200 · tijuca@exemplo.example")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Débito Automático" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Recibos por E-mail" })).not.toBeInTheDocument();
    expect(screen.getByText(/Agenda, avisos e graduação ficam ocultos enquanto o acesso estiver reduzido/)).toBeInTheDocument();
    const history = within(screen.getByRole("region", { name: "Histórico e Recibos" }));
    expect(history.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Referência", "Pago em", "Valor", "Recibo"]);
    expect(history.getAllByRole("row").slice(1)).toHaveLength(1);
    expect(history.getByRole("link", { name: "Baixar recibo de Muay Thai · jul/2026" })).toHaveAttribute("href", expect.stringContaining("RC-7"));
    expect(history.queryByText("Muay Thai · jun/2026")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver Carteirinha" })).toHaveAttribute("href", "/portal/carteirinha?aluno=s1");
  });

  it("CA4: reduzido sem telefone mostra só o e-mail; sem unidade não há cartão; no celular só o texto curto e a nota curta", async () => {
    serve(finance({ reduced: true, history: reducedHistory }));
    const { unmount } = setup("/portal/financeiro", { reduced: true, unit: { ...unit, phone: null } });
    const contact = within(await screen.findByRole("region", { name: "Fale com a Academia" }));
    expect(contact.queryByRole("link")).not.toBeInTheDocument();
    expect(contact.getByText("tijuca@exemplo.example")).toBeInTheDocument();
    unmount(); queryClient.clear();

    const gone = setup("/portal/financeiro", { reduced: true, unit: null });
    await screen.findByRole("button", { name: /^Pagar / });
    expect(screen.queryByRole("region", { name: "Fale com a Academia" })).not.toBeInTheDocument();
    gone.unmount(); queryClient.clear();

    setDeviceNarrow(true);
    setup("/portal/financeiro", { reduced: true, unit });
    const narrow = within(await screen.findByRole("region", { name: "Fale com a Academia" }));
    expect(narrow.getByText("A equipe da Tijuca responde pelo telefone ou e-mail.")).toBeInTheDocument();
    expect(narrow.queryByText(/tijuca@exemplo/)).not.toBeInTheDocument();
    expect(screen.getByText(/A carteirinha mostra o selo/)).toBeInTheDocument();
    const recibos = within(screen.getByRole("region", { name: "Recibos" }));
    expect(recibos.getByText("pago em 15/07")).toBeInTheDocument();
    expect(recibos.queryByText("Muay Thai · jun/2026")).not.toBeInTheDocument();
  });

  it("CA5: reduzido sem pagamento no ano mostra o vazio", async () => {
    serve(finance({ reduced: true, history: [reducedHistory[1]] }));
    setup("/portal/financeiro", { reduced: true, unit });
    expect(await screen.findByText("Nenhum Histórico Neste Ano")).toBeInTheDocument();
  });

  it("CA7: reduzido, falha do Financeiro mostra Tentar de novo, 403 mostra sem permissão e o axe passa nos dois temas", async () => {
    let calls = 0;
    serve(() => (++calls === 1 ? new HttpResponse(null, { status: 500 }) : HttpResponse.json(finance({ reduced: true, history: reducedHistory }))));
    const user = userEvent.setup();
    const { unmount } = setup("/portal/financeiro", { reduced: true, unit });
    await user.click(await screen.findByRole("button", { name: "Tentar de Novo" }));
    await screen.findByRole("region", { name: "Fale com a Academia" });
    unmount(); queryClient.clear();

    serve(() => new HttpResponse(null, { status: 403 }));
    const denied = setup("/portal/financeiro", { reduced: true, unit });
    expect(await screen.findByText("Esta área não está disponível para você")).toBeInTheDocument();
    denied.unmount(); queryClient.clear();

    for (const dark of [false, true]) {
      setDevicePrefersDark(dark);
      serve(finance({ reduced: true, history: reducedHistory }));
      const view = setup("/portal/financeiro", { reduced: true, unit });
      await screen.findByRole("region", { name: "Fale com a Academia" });
      await waitFor(async () => expect(await axeViolations(view.container)).toEqual([]));
      view.unmount(); queryClient.clear();
    }
  });

  it("CA13 (issue 98): ?cobranca= aberta de quem paga escolhe o aluno dela e abre Pagar; fechar tira ?cobranca=", async () => {
    const two = [
      { id: "s1", name: "Ana Souza", photoUrl: null, self: true, openCents: 12000 },
      { id: "s2", name: "Davi Souza", photoUrl: null, self: false, openCents: 9000 },
    ];
    serve(({ request }) => HttpResponse.json(finance({ students: two, selectedStudentId: new URL(request.url).searchParams.get("studentId") ?? "s1" })));
    server.use(
      http.get("/api/v1/portal/charges/c9", () => HttpResponse.json({ id: "c9", studentId: "s2", status: "OPEN", canPay: true, receipt: null })),
      http.get("/api/v1/portal/payments/options", () =>
        HttpResponse.json({ online: true, unit: centro, totalCents: 9000, methods: ["PIX"], charges: [{ chargeId: "c9", studentId: "s2", studentName: "Davi Souza", referenceLabel: "Judô · 10/2026", dueOn: "2026-10-05", amountCents: 9000 }] }),
      ),
    );
    const user = userEvent.setup();
    setup("/portal/financeiro?cobranca=c9");
    const dialog = within(await screen.findByRole("dialog", { name: "Pagar" }));
    expect(await dialog.findByRole("button", { name: /^Pagar R\$\s90,00$/ })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("aluno=s2"));
    expect(screen.getByTestId("where")).toHaveTextContent("cobranca=c9");
    await user.click(dialog.getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent("/portal/financeiro?aluno=s2"));
    expect(screen.getByTestId("where")).not.toHaveTextContent("cobranca");
  });

  it("CA13 (issue 98): ?cobranca= paga mostra o recibo; desconhecida mostra não encontrada", async () => {
    serve(finance());
    server.use(
      http.get("/api/v1/portal/charges/h1", () => HttpResponse.json({ id: "h1", studentId: "s1", status: "PAID", canPay: false, receipt: { number: 7, code: "RC-7", suffix: "" } })),
      http.get("/api/v1/portal/charges/zz", () => HttpResponse.json({ code: "NOT_FOUND", message: "x", changed: false, fields: [], traceId: "t" }, { status: 404 })),
    );
    const paid = setup("/portal/financeiro?cobranca=h1");
    const dialog = within(await screen.findByRole("dialog", { name: "Cobrança" }));
    expect(await dialog.findByText("Cobrança Paga")).toBeInTheDocument();
    expect(dialog.getByRole("link", { name: "Baixar Recibo" })).toBeInTheDocument();
    paid.unmount(); queryClient.clear();
    setup("/portal/financeiro?cobranca=zz");
    expect(await within(await screen.findByRole("dialog", { name: "Cobrança" })).findByText("Cobrança Não Encontrada")).toBeInTheDocument();
  });

  it("CA11: o axe não acusa violação nos dois temas", async () => {
    for (const dark of [false, true]) {
      setDevicePrefersDark(dark);
      serve(finance());
      const { container, unmount } = setup();
      await screen.findByRole("region", { name: "Em Aberto" });
      await waitFor(async () => expect(await axeViolations(container)).toEqual([]));
      unmount(); queryClient.clear();
    }
  });
});
