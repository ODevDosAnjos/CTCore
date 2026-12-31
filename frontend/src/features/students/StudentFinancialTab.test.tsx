import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter, Route, Routes } from "react-router";
import { currentLocation, history, LocationProbe } from "@/test/location";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import type { ChargeRow } from "@/features/charges/types";
import { ReadOnlyContext } from "@/features/subscription/ReadOnlyContext";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { PermissionsFrame } from "@/test/PermissionsFrame";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { summarize } from "./studentFinancialSummary";
import { StudentRecordPage } from "./StudentRecordPanel";
import type { StudentRecord } from "./types";

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
const record: StudentRecord = {
  id: "s1", name: "Ana Souza", photoUrl: null, birthDate: "1990-05-02", age: 36, minor: false, ageRange: null, registeredUnit: { id: "u1", name: "Centro" }, seals: [],
  contact: { phone: "21912345678", email: "ana@alfa.test", emailProblem: false }, cpf: null,
  address: { postalCode: "01001000", street: "Rua Um", number: "1", complement: null, district: "Centro", city: "Rio", state: "RJ" }, guardians: [],
};
const charge = (over: Partial<ChargeRow> = {}): ChargeRow => ({
  id: "c1", student: { id: "s1", name: "Ana Souza", photoUrl: null }, unit: { id: "u1", name: "Centro" }, type: "MONTHLY", modality: { id: "m1", name: "Jiu-Jitsu" },
  referenceMonth: "2026-03-01", description: null, amountCents: 12000, dueOn: "2026-03-05", status: "OVERDUE", payment: null, daysLate: null, ...over,
});
const paid = charge({ id: "c2", referenceMonth: "2026-02-01", dueOn: "2026-02-05", status: "PAID", payment: { method: "PIX_MP", paidAt: "2026-02-04T12:00:00Z", amountCents: 12000 } });
const list = (items: ChargeRow[]) => ({ studentSummary: summarize(items), items, page: 1, size: 100, total: items.length, counts: { overdue: 0, dueToday: 0, inReview: 0, paidMonth: 0, all: 0 }, totals: { count: items.length, amountCents: 0, paidCents: 0, openCents: 0 } });

let queries: string[];
let benefitQueries: string[];

function setup(opts: { role?: string; noBenefits?: boolean; charges?: () => Response | Promise<Response>; readOnly?: boolean | string } = {}) {
  queries = [];
  benefitQueries = [];
  const role = opts.role ?? "COORDINATOR";
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: { ...mockPermissions(role), ...(opts.noBenefits && { BENEFITS: "NONE" }) } })),
    http.get("/api/v1/benefits", ({ request }) => {
      benefitQueries.push(new URL(request.url).search);
      return HttpResponse.json({ items: [{ id: "b1", type: "PERCENT", value: 30, modality: { id: "m1", name: "Jiu-Jitsu" }, reason: null, reasonText: "Atleta", validUntil: null, grantedBy: "Gestora" }] });
    }),
    http.get("/api/v1/students/s1/record", () => HttpResponse.json(record)),
    http.get("/api/v1/students/s1/enrollment", () => HttpResponse.json({ id: null, status: "NONE", enrolledAt: null, reopenedAt: null, modalities: [] })),
    http.get("/api/v1/charges", ({ request }) => {
      queries.push(new URL(request.url).search);
      return opts.charges ? opts.charges() : HttpResponse.json(list([charge(), paid]));
    }),
    http.get("/api/v1/charges/c1", () =>
      HttpResponse.json({
        charge: charge(), toleranceDays: 5, composition: { plan: null, planCents: 12000, benefitType: null, benefitCents: 0, amountCents: 12000, periodStart: null, periodEnd: null, proratedDays: 0, proratedCents: 0 },
        payer: { id: "s1", name: "Ana Souza", kind: "STUDENT" }, origin: null, replacedBy: [], reason: null, canceledAt: null, canceledBy: null, payments: [], reminders: [], refunds: [],
        actions: { cancel: true, renegotiate: true, registerPayment: false, refund: false },
      }),
    ),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/alunos/s1"]}>
        <LocationProbe />
        <SessionProvider>
          {/* A ficha é tela: no App ela fica na área central (main) da moldura. */}
          <ReadOnlyContext.Provider value={opts.readOnly ?? false}>
            <main><Routes><Route path="/alunos/:id" element={<PermissionsFrame><StudentRecordPage /></PermissionsFrame>} /></Routes></main>
          </ReadOnlyContext.Provider>
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

// A ficha é tela na moldura (RNF-59, issue 788): o conteúdo fica na área central.
async function openTab(user = userEvent.setup()) {
  await user.click(await screen.findByRole("tab", { name: "Financeiro" }));
  return document.body;
}

describe("aba Financeiro da ficha (RF-COB-02, R14)", () => {
  it("CA7, CA9: mostra os cartões e a tabela, sem a frase das taxas, com a ação certa por linha; o cabeçalho mostra Em atraso", async () => {
    setup();
    const dialog = await openTab();
    expect(await within(dialog).findByText("Jiu-Jitsu · 03/2026")).toBeInTheDocument();
    expect(within(dialog).getAllByText("R$ 120,00", { selector: "[data-stat-value]" })).toHaveLength(3);
    expect(within(dialog).getByText("Pago em 2026")).toBeInTheDocument();
    expect(within(dialog).getByText("1 pagamento")).toBeInTheDocument();
    expect(within(dialog).queryByText(/taxas do meio de pagamento/i)).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /Registrar pagamento: Jiu-Jitsu · 03\/2026/i })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /Recibo: Jiu-Jitsu · 02\/2026/ })).toBeInTheDocument();
    expect(within(dialog).getAllByText("Em Atraso").length).toBeGreaterThanOrEqual(2);
    expect(within(dialog).getByText("Paga")).toBeInTheDocument();
    expect(queries[0]).toBe("?studentId=s1&page=1&size=25");
  });

  it("issue 112 (CA13, CA14): os cartões vêm do resumo de todas as cobranças, e a página fica no endereço sem ir para outra aba", async () => {
    const user = userEvent.setup();
    // A vencida não está na primeira página; só o resumo do servidor a conhece.
    const studentSummary = summarize([charge({ id: "old", dueOn: "2021-01-05", amountCents: 7000 })]);
    setup({ charges: () => HttpResponse.json({ ...list([paid]), size: 25, total: 130, studentSummary }) });
    const dialog = await openTab(user);
    expect(await within(dialog).findByText("1–25 de 130")).toBeInTheDocument();
    expect(within(dialog).getAllByText("R$ 70,00", { selector: "[data-stat-value]" })).toHaveLength(2);
    expect(within(dialog).getAllByText("Em Atraso").length).toBeGreaterThanOrEqual(2);
    await user.click(within(dialog).getByRole("button", { name: "Próxima Página" }));
    await waitFor(() => expect(queries).toContain("?studentId=s1&page=2&size=25"));
    expect(currentLocation().search).toBe("?aba=financeiro&financeiro.pagina=2");
    await user.click(screen.getByRole("tab", { name: "Histórico" }));
    expect(currentLocation().search).not.toContain("historico.pagina");
  });

  it("CA9: Registrar pagamento abre o registro da cobrança e, concluído, a lista recarrega", async () => {
    const user = userEvent.setup();
    server.use(
      http.post("/api/v1/charges/c1/payments", () => HttpResponse.json({ receipt: { number: 7, code: "ABC" }, receiptEmail: "NOT_REQUESTED" }, { status: 201 })),
    );
    setup();
    const dialog = await openTab(user);
    await user.click(await within(dialog).findByRole("button", { name: /Registrar pagamento: Jiu-Jitsu · 03\/2026/i }));
    const pay = await screen.findByRole("dialog", { name: "Registrar Pagamento" });
    await user.click(within(pay).getByRole("button", { name: "Registrar pagamento" }));
    expect(await within(pay).findByText("Recibo Número 7")).toBeInTheDocument();
    expect(within(screen.getByTestId("toast-live")).getByText("Pagamento registrado.")).toBeInTheDocument();
    await user.click(within(pay).getAllByRole("button", { name: "Fechar" }).at(-1)!);
    // D2: a escrita invalida o que está na tela e o fechamento recarrega; basta a lista ter sido buscada de novo.
    await waitFor(() => expect(queries.length).toBeGreaterThanOrEqual(2));
  });

  it("CA9: cobrança em conferência tem Abrir e abre o painel da cobrança", async () => {
    const user = userEvent.setup();
    setup({ charges: () => HttpResponse.json(list([charge({ status: "IN_REVIEW" })])) });
    const dialog = await openTab(user);
    await user.click(await within(dialog).findByRole("button", { name: /Abrir: Jiu-Jitsu · 03\/2026/ }));
    const panelCharge = await screen.findByRole("dialog", { name: /Jiu-Jitsu · 03\/2026/i });
    expect(within(panelCharge).queryByRole("link", { name: /Ana|Bruno|Souza|Lima/ })).toBeNull();
    expect(currentLocation().search).toBe("?aba=financeiro&cobranca=c1");
    act(() => history(-1));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /Jiu-Jitsu · 03\/2026/i })).toBeNull());
    expect(currentLocation().search).toBe("?aba=financeiro");
  });

  it("CA9: Paga com atraso aparece com selo próprio", async () => {
    setup({ charges: () => HttpResponse.json(list([{ ...paid, status: "PAID_LATE" }])) });
    expect(await within(await openTab()).findByText("Paga com Atraso")).toBeInTheDocument();
  });

  it("CA8: Nova cobrança avulsa abre a cobrança com o aluno; Professor nem tem a aba", async () => {
    const user = userEvent.setup();
    setup();
    const dialog = await openTab(user);
    await user.click(await within(dialog).findByRole("button", { name: "Nova Cobrança Avulsa" }));
    expect(await screen.findByRole("dialog", { name: "Nova Cobrança Avulsa" })).toBeInTheDocument();
  });

  it("CA10: a 390 px as cobranças viram cartões em Em aberto e Pagos", async () => {
    const original = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
    try {
      setup();
      const dialog = await openTab();
      expect(await within(dialog).findByRole("heading", { name: "Em Aberto" })).toBeInTheDocument();
      expect(within(dialog).getByRole("heading", { name: "Pagos" })).toBeInTheDocument();
      expect(within(dialog).queryByRole("table")).toBeNull();
      expect(within(dialog).getByText(/^Pix · 04\/02$/)).toBeInTheDocument();
      expect(within(dialog).getByText(/^venceu 05\/03 · \d+ dias$/)).toBeInTheDocument();
    } finally {
      window.matchMedia = original;
    }
  });

  it("CA18: sem cobrança em atraso o cabeçalho mostra Em dia", async () => {
    setup({ charges: () => HttpResponse.json(list([paid])) });
    const dialog = document.body;
    expect((await within(dialog).findAllByText("Em Dia")).length).toBeGreaterThan(0);
  });

  it("CA18: Professor não vê a aba nem o selo, e a chamada de cobranças nem é feita", async () => {
    setup({ role: "TEACHER" });
    const dialog = document.body;
    await within(dialog).findByText("Ana Souza");
    expect(within(dialog).queryByRole("tab", { name: "Financeiro" })).toBeNull();
    expect(within(dialog).queryByText("Em Dia")).toBeNull();
    expect(queries).toEqual([]);
    expect(benefitQueries).toEqual([]);
  });

  it("901 CA1: a aba mostra os benefícios ativos num cartão", async () => {
    setup();
    const dialog = await openTab();
    expect(await within(dialog).findByRole("heading", { name: "Benefícios Ativos", level: 2 })).toBeInTheDocument();
    expect(await within(dialog).findByText("Bolsa 30%")).toBeInTheDocument();
    expect(benefitQueries).toEqual(["?studentId=s1&status=ACTIVE&size=25"]);
  });

  it("901 CA5: sem a permissão de Benefícios não há trecho nem pedido", async () => {
    setup({ noBenefits: true });
    const without = await openTab();
    await within(without).findByText("Jiu-Jitsu · 03/2026");
    expect(within(without).queryByRole("heading", { name: "Benefícios Ativos" })).toBeNull();
    expect(benefitQueries).toEqual([]);
  });

  const rows = () => HttpResponse.json(list([charge(), paid, charge({ id: "c3", referenceMonth: "2026-01-01", status: "IN_REVIEW" })]));
  const actions = [/Registrar pagamento: Jiu-Jitsu · 03\/2026/i, /Recibo: Jiu-Jitsu · 02\/2026/, /Abrir: Jiu-Jitsu · 01\/2026/];

  it("RN-ASS-28: em Somente leitura, Registrar pagamento, Recibo e Abrir ficam ativos e o pagamento conclui", async () => {
    const user = userEvent.setup();
    server.use(http.post("/api/v1/charges/c1/payments", () => HttpResponse.json({ receipt: { number: 7, code: "ABC" }, receiptEmail: "NOT_REQUESTED" }, { status: 201 })));
    setup({ charges: rows, readOnly: true });
    const dialog = await openTab(user);
    for (const name of actions) expect(await within(dialog).findByRole("button", { name })).not.toHaveAttribute("aria-disabled");
    await user.click(within(dialog).getByRole("button", { name: actions[0]! }));
    const pay = await screen.findByRole("dialog", { name: "Registrar Pagamento" });
    await user.click(within(pay).getByRole("button", { name: "Registrar pagamento" }));
    expect(await within(pay).findByText("Recibo Número 7")).toBeInTheDocument();
  });

  it("RN-PNL-03: o suporte sem liberação abre o recibo e a cobrança, mas não registra pagamento", async () => {
    setup({ charges: rows, readOnly: "Suporte somente para consulta." });
    const dialog = await openTab();
    expect(await within(dialog).findByRole("button", { name: actions[0]! })).toHaveAttribute("aria-disabled", "true");
    for (const name of actions.slice(1)) expect(within(dialog).getByRole("button", { name })).not.toHaveAttribute("aria-disabled");
  });

  it("CA20: sem cobranças mostra o estado vazio", async () => {
    setup({ charges: () => HttpResponse.json(list([])) });
    const dialog = await openTab();
    expect(await within(dialog).findByText("Este aluno ainda não tem cobranças.")).toBeInTheDocument();
  });

  it("CA20: 500 pede nova tentativa e a nova tentativa traz a lista", async () => {
    const user = userEvent.setup();
    let fail = true;
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    setup({ charges: async () => (await gate, fail ? HttpResponse.json({ code: "X" }, { status: 500 }) : HttpResponse.json(list([charge()]))) });
    const dialog = await openTab(user);
    expect(await within(dialog).findByText("Carregando…")).toBeInTheDocument();
    release();
    const retry = await within(dialog).findByRole("button", { name: "Tentar de Novo" });
    fail = false;
    await user.click(retry);
    expect(await within(dialog).findByText("Jiu-Jitsu · 03/2026")).toBeInTheDocument();
  });

  it("CA20: 403 mostra sem permissão", async () => {
    setup({ charges: () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }) });
    expect(await within(await openTab()).findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("CA20: a 360 px a aba passa no axe nos dois temas", async () => {
    for (const dark of [false, true]) {
      setDevicePrefersDark(dark);
      window.innerWidth = 360;
      const { unmount } = setup();
      const dialog = await openTab();
      await within(dialog).findByText("Jiu-Jitsu · 03/2026");
      await waitFor(async () => expect(await axeViolations(dialog)).toEqual([]));
      unmount();
    }
  });
});
