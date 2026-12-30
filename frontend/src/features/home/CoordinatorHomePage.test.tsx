import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { MemoryRouter, useLocation } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { portalShellOk } from "@/test/portalShell";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { CoordinatorHomeData } from "./CoordinatorHomePage";

// RF-INI-01: Início do Coordenador com o MSW de duas unidades.
const A = "00000000-0000-0000-0000-0000000012a1";
const B = "00000000-0000-0000-0000-0000000012a2";
const reachable = [
  { id: A, name: "Barra", shortName: "barra" },
  { id: B, name: "Tijuca", shortName: "tijuca" },
];
const unitZero = { overdueCents: 0, overdueCount: 0, dueTodayCount: 0, pendingProofs: 0, blockingSoonCount: 0, openRequests: 0, termPendingCount: 0, incompleteCount: 0, emailProblemCount: 0, classesWithoutHeadCount: 0 };
const allView: CoordinatorHomeData = {
  activeStudents: 190,
  receivedCents: 2757000,
  receivedPreviousCents: 2500000,
  refundedCents: 0,
  monthDueCents: 3000000,
  studentsIn: 9,
  studentsOut: 1,
  overdueCents: 385500,
  overdueCount: 23,
  termPendingCount: 0,
  incompleteCount: 0,
  emailProblemCount: 0,
  units: [
    { ...unitZero, id: A, name: "Barra", activeStudents: 128, receivedCents: 1845000, receivedPreviousCents: 1600000, overdueCents: 287500, overdueCount: 17, pendingProofs: 3, blockingSoonCount: 2 },
    { ...unitZero, id: B, name: "Tijuca", activeStudents: 64, receivedCents: 912000, receivedPreviousCents: 900000, overdueCents: 98000, overdueCount: 6, pendingProofs: 1, openRequests: 2 },
  ],
  deletionRequests: [],
};
const previewView = { referenceMonth: "2026-12-01", days: [], count: 180, totalCents: 3150000, previousMonthTotalCents: 0, skipped: [] };
const pedido = { id: "r1", requestedAt: "2026-11-01T15:00:00Z", dueAt: "2026-11-21T15:00:00Z", students: [{ id: "s1", name: "Bia Souza" }, { id: "s2", name: "Caio Souza" }] };
const oneView: CoordinatorHomeData = { ...allView, activeStudents: 64, units: [allView.units[1]] };

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.example", name: "Marcos Leão" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});

function Where() {
  const l = useLocation();
  return <span data-testid="where">{l.pathname + l.search}</span>;
}

const calls: string[] = [];
const previewCalls: string[] = [];
let preview: () => Response = () => HttpResponse.json(previewView);
function setup(role = "COORDINATOR", home: (url: URL) => Response | Promise<Response> = (url) => HttpResponse.json(url.searchParams.get("unitId") ? oneView : allView)) {
  calls.length = 0;
  previewCalls.length = 0;
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    // Professor usa a moldura do portal (issue 789).
    portalShellOk,
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: role === "COORDINATOR", units: reachable })),
    http.get("/api/v1/billing/generation-preview", ({ request }) => {
      previewCalls.push(new URL(request.url).search);
      return preview();
    }),
    http.get("/api/v1/billing/payment-cases", () => HttpResponse.json({ items: [] })),
    http.get("/api/v1/home/getting-started", () => HttpResponse.json({ steps: [{ id: "LOGO", done: false, unitId: null }] })),
    http.get("/api/v1/home/coordinator", ({ request }) => {
      const url = new URL(request.url);
      calls.push(url.search);
      return home(url);
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/"]}>
        <SessionProvider>
          <App />
          <Where />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}
const ready = () => screen.findByText("Alunos Ativos", { selector: "p" });
const attention = () => within(screen.getByRole("region", { name: /^Precisa de atenção$/i }));
const where = () => screen.getByTestId("where");
const stat = (label: string) => screen.getByText(label, { selector: "p" }).parentElement as HTMLElement;

// Quarta-feira, 11/11/2026, meio-dia em São Paulo.
beforeEach(() => {
  localStorage.clear();
  preview = () => HttpResponse.json(previewView);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-11T15:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("CoordinatorHomePage (RF-INI-01)", () => {
  it("CA2, CA8, CA9: saudação, quatro cartões, previsto da prévia e a tabela por unidade", async () => {
    setup();
    await ready();
    expect(screen.getByRole("heading", { name: /^Olá, Marcos$/i, level: 1 })).toBeInTheDocument();
    expect(screen.getByText("quarta-feira, 11 de novembro")).toBeInTheDocument();
    expect(calls).toEqual([""]);
    expect(previewCalls).toEqual([""]);
    expect(within(stat("Recebido no Mês")).getByText("10% a mais que outubro até o dia 11")).toBeInTheDocument();
    expect(stat("Em Atraso")).toHaveTextContent("23 cobranças · 13% do previsto no mês");
    expect(within(stat("Alunos Ativos")).getByText("9 entradas · 1 saída no mês")).toBeInTheDocument();
    const forecast = stat("Previsto para 1º de dezembro");
    expect(forecast).toHaveTextContent(/R\$\s31\.500,00/);
    expect(within(forecast).getByRole("link", { name: "180 mensalidades" })).toHaveAttribute("href", "/cobrancas/proximas-mensalidades");
    const table = within(screen.getByRole("region", { name: /^Por unidade$/i }));
    expect(table.getAllByRole("row")).toHaveLength(3);
    expect(table.getByRole("columnheader", { name: "Mês Anterior" })).toBeInTheDocument();
    expect(table.getByRole("cell", { name: /^R\$\s16\.000,00$/ })).toBeInTheDocument();
    expect(table.getByRole("button", { name: "Pendências da Barra: 22" })).toBeInTheDocument();
    expect(screen.queryByText("A Receber")).not.toBeInTheDocument();
    // RF-CAD-05: os primeiros passos ficam entre a atenção e os números.
    expect(await screen.findByRole("link", { name: "Enviar logo" })).toHaveAttribute("href", "/configuracoes/organizacao?aba=geral");
    const text = screen.getByRole("main").textContent ?? "";
    const at = ["Precisa de Atenção", "Primeiros Passos", "Alunos Ativos"].map((s) => text.indexOf(s));
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(at).not.toContain(-1);
  });

  it.each([
    [{ receivedPreviousCents: 0 }, "Recebido no Mês", "Nada recebido em outubro até o dia 11"],
    [{ receivedPreviousCents: 3000000 }, "Recebido no Mês", "8% a menos que outubro até o dia 11"],
    [{ refundedCents: 15000 }, "Recebido no Mês", "10% a mais que outubro até o dia 11 · Devolvido: R$ 150,00"],
    [{ receivedPreviousCents: 0, refundedCents: 5000 }, "Recebido no Mês", "Nada recebido em outubro até o dia 11 · Devolvido: R$ 50,00"],
    // Mês anterior negativo (só devolução) não é base de comparação nem é "nada recebido".
    [{ receivedPreviousCents: -5000, refundedCents: 5000 }, "Recebido no Mês", "Devolvido: R$ 50,00"],
    [{ monthDueCents: 0 }, "Em Atraso", "23 cobranças"],
    [{ overdueCount: 0, overdueCents: 0 }, "Em Atraso", "nenhuma cobrança"],
  ])("CA2: %o mostra em %s: %s", async (change, label, note) => {
    setup("COORDINATOR", () => HttpResponse.json({ ...allView, ...change }));
    await ready();
    expect(stat(label).querySelector("p[data-tone]")!.textContent).toBe(note);
  });

  it("1265: recebido negativo aparece com o sinal no cartão e na tabela, sem nota quando não há o que comparar nem devolvido", async () => {
    const units = [{ ...allView.units[0], receivedCents: -5000, receivedPreviousCents: -100 }, allView.units[1]];
    setup("COORDINATOR", () => HttpResponse.json({ ...allView, receivedCents: -5000, receivedPreviousCents: -100, units }));
    await ready();
    expect(stat("Recebido no Mês")).toHaveTextContent(/-R\$\s50,00/);
    expect(stat("Recebido no Mês").querySelector("p[data-tone]")).toBeNull();
    const table = within(screen.getByRole("region", { name: /^Por unidade$/i }));
    expect(table.getByRole("cell", { name: /^-R\$\s50,00$/ })).toBeInTheDocument();
    expect(table.getByRole("cell", { name: /^-R\$\s1,00$/ })).toBeInTheDocument();
  });

  it("CA7: só os grupos com contagem, cada um com o total e o número das unidades; sem nenhum, não há cartão", async () => {
    setup();
    await ready();
    expect(attention().getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Cobranças em atraso23Barra: 17Tijuca: 6",
      "Comprovantes em conferência4Barra: 3Tijuca: 1",
      "Bloqueios nos próximos 5 dias2Barra: 2",
      "Pedidos do portal2Tijuca: 2",
    ]);
  });

  it("CA7: sem grupo nem caso de pagamento o cartão não aparece", async () => {
    setup("COORDINATOR", () => HttpResponse.json({ ...allView, units: allView.units.map((u) => ({ ...u, ...unitZero })) }));
    await ready();
    expect(screen.queryByRole("heading", { name: /^Precisa de atenção$/i })).not.toBeInTheDocument();
  });

  it.each([
    ["Cobranças em atraso, Tijuca: 6", "/cobrancas/atrasados", B],
    ["Comprovantes em conferência, Barra: 3", "/cobrancas/conferencia", A],
    ["Bloqueios nos próximos 5 dias, Barra: 2", "/cobrancas/atrasados?faixa=BLOCKING_SOON", A],
    ["Pedidos do portal, Tijuca: 2", "/operacao/pedidos", B],
    ["Cobranças em atraso: 23", "/cobrancas/atrasados", null],
  ])("CA6: %s abre %s com a unidade certa", async (name, path, unit) => {
    const user = userEvent.setup();
    setup();
    await ready();
    await user.click(attention().getByRole("button", { name }));
    expect(where()).toHaveTextContent(path);
    expect(localStorage.getItem("ctcore.unitScope.l1")).toBe(unit);
  });

  it.each([
    ["dueTodayCount", "Vencimentos de hoje: 1", "/cobrancas?quick=DUE_TODAY"],
    ["termPendingCount", "Termos pendentes: 1", "/alunos?seal=TERM_PENDING&status=ACTIVE"],
    ["incompleteCount", "Cadastros incompletos: 1", "/alunos?seal=INCOMPLETE_REGISTRATION&status=ACTIVE"],
    ["emailProblemCount", "E-mails com problema: 1", "/alunos?seal=EMAIL_PROBLEM&status=ACTIVE"],
    ["classesWithoutHeadCount", "Turmas sem professor ativo: 1", "/turmas?withoutActiveHead=true"], // RN-PRO-05 (#1185)
  ])("CA4: %s abre a lista filtrada", async (field, name, path) => {
    const user = userEvent.setup();
    setup("COORDINATOR", () => HttpResponse.json({ ...allView, [field]: 1, units: [{ ...allView.units[0], ...unitZero, [field]: 1 }] }));
    await ready();
    await user.click(attention().getByRole("button", { name }));
    expect(where()).toHaveTextContent(path);
  });

  it("#1185 CA1: turmas sem professor ativo somam as unidades, e o atalho da unidade a escolhe", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", () => HttpResponse.json({ ...allView, units: allView.units.map((u, i) => ({ ...u, ...unitZero, classesWithoutHeadCount: i + 1 })) }));
    await ready();
    expect(attention().getByRole("button", { name: "Turmas sem professor ativo: 3" })).toBeInTheDocument();
    await user.click(attention().getByRole("button", { name: "Turmas sem professor ativo, Tijuca: 2" }));
    expect(where()).toHaveTextContent("/turmas?withoutActiveHead=true");
    expect(localStorage.getItem("ctcore.unitScope.l1")).toBe(B);
  });

  it("CA4: nos selos o total é o do servidor, não a soma das unidades (o aluno em duas conta uma vez)", async () => {
    setup("COORDINATOR", () => HttpResponse.json({ ...allView, incompleteCount: 1, units: allView.units.map((u) => ({ ...u, ...unitZero, incompleteCount: 1 })) }));
    await ready();
    expect(attention().getByRole("button", { name: "Cadastros incompletos: 1" })).toBeInTheDocument();
  });

  it("CA9: Pendências da linha escolhe a unidade", async () => {
    const user = userEvent.setup();
    setup();
    await ready();
    await user.click(screen.getByRole("button", { name: "Pendências da Tijuca: 9" }));
    expect(localStorage.getItem("ctcore.unitScope.l1")).toBe(B);
    expect(await screen.findByText("Alunos Ativos", { selector: "p" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: /^Por unidade$/i })).not.toBeInTheDocument();
  });

  it("CA8, CA9: com uma unidade escolhida, as chamadas levam unitId e não há tabela nem número por unidade", async () => {
    localStorage.setItem("ctcore.unitScope.l1", B);
    setup();
    await ready();
    expect(calls).toEqual([`?unitId=${B}`]);
    expect(previewCalls).toEqual([`?unitId=${B}`]);
    expect(within(stat("Alunos Ativos")).getByText("64")).toBeInTheDocument();
    expect(screen.queryByText(/^Tijuca: /)).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: /^Por unidade$/i })).not.toBeInTheDocument();
  });

  it("CA11: a ordem é atenção, pedidos de exclusão, números e por unidade", async () => {
    setup("COORDINATOR", () => HttpResponse.json({ ...allView, deletionRequests: [pedido] }));
    await ready();
    const text = screen.getByRole("main").textContent!.toLowerCase();
    const at = ["precisa de atenção", "pedidos de exclusão", "recebido no mês", "por unidade"].map((s) => text.indexOf(s));
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(at[0]).toBeGreaterThanOrEqual(0);
  });

  it("CA11: erro da prévia mostra o erro, e tentar de novo refaz", async () => {
    const user = userEvent.setup();
    preview = () => HttpResponse.json({ code: "INTERNAL", message: "x" }, { status: 500 });
    setup();
    const retry = await screen.findByRole("button", { name: /^Tentar de Novo$/i });
    preview = () => HttpResponse.json(previewView);
    await user.click(retry);
    await ready();
  });

  it("CA1: o Professor vê o Início de hoje, sem chamar a rota nova", async () => {
    setup("TEACHER");
    expect(await screen.findByRole("heading", { name: /^Olá/, level: 1 })).toBeInTheDocument();
    expect(calls).toEqual([]);
  });

  it("CA9: carregando enquanto a rota demora", async () => {
    setup("COORDINATOR", async () => {
      await delay("infinite");
      return HttpResponse.json(allView);
    });
    expect(await screen.findByText("Carregando…")).toBeInTheDocument();
    expect(screen.queryByText("Alunos Ativos", { selector: "p" })).not.toBeInTheDocument();
  });

  it("CA9: erro com Tentar de novo, que refaz a chamada", async () => {
    const user = userEvent.setup();
    let fail = true;
    setup("COORDINATOR", () => (fail ? HttpResponse.json({ code: "INTERNAL", message: "x" }, { status: 500 }) : HttpResponse.json(allView)));
    const retry = await screen.findByRole("button", { name: /^Tentar de Novo$/i });
    const before = calls.length;
    fail = false;
    await user.click(retry);
    await ready();
    expect(calls.length).toBeGreaterThan(before);
  });

  it("CA9: organização sem unidade ativa mostra o vazio", async () => {
    setup("COORDINATOR", () => HttpResponse.json({ ...allView, units: [] }));
    expect(await screen.findByText("Nenhuma unidade ativa")).toBeInTheDocument();
  });

  it("CA9: 403 mostra o sem permissão", async () => {
    setup("COORDINATOR", () => HttpResponse.json({ code: "FORBIDDEN", message: "x" }, { status: 403 }));
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA9: sem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    const { container } = setup();
    await ready();
    expect(await axeViolations(container)).toEqual([]);
  });

  it.each([
    ["2026-11-21T15:00:00Z", "faltam 10 dias"],
    ["2026-11-12T15:00:00Z", "falta 1 dia"],
    ["2026-11-11T20:00:00Z", "vence hoje"],
    ["2026-11-08T15:00:00Z", "prazo vencido há 3 dias"],
  ])("RF-LGP-03 CA6: pedido com prazo %s mostra %s, nome como link para a ficha e a data do pedido", async (dueAt, label) => {
    setup("COORDINATOR", () => HttpResponse.json({ ...allView, deletionRequests: [{ ...pedido, dueAt }] }));
    await ready();
    const section = within(screen.getByRole("region", { name: /^Pedidos de exclusão de dados$/i }));
    expect(section.getByRole("link", { name: "Bia Souza" })).toHaveAttribute("href", "/alunos/s1");
    expect(section.getByRole("link", { name: "Caio Souza" })).toHaveAttribute("href", "/alunos/s2");
    expect(section.getByText(`Pedido em 01/11/2026 · ${label}`)).toBeInTheDocument();
  });

  it("RF-LGP-03 CA7: sem pedido a seção não existe", async () => {
    setup();
    await ready();
    expect(screen.queryByRole("heading", { name: /Pedidos de exclusão/i })).not.toBeInTheDocument();
  });

  it("RF-LGP-03 CA7: com a unidade escolhida no topo a seção continua", async () => {
    localStorage.setItem("ctcore.unitScope.l1", B);
    setup("COORDINATOR", () => HttpResponse.json({ ...oneView, deletionRequests: [pedido] }));
    expect(await screen.findByRole("heading", { name: /^Pedidos de exclusão de dados$/i, level: 2 })).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("RF-LGP-03 CA8: seção de pedidos sem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    const { container } = setup("COORDINATOR", () => HttpResponse.json({ ...allView, deletionRequests: [pedido] }));
    await ready();
    expect(await axeViolations(container)).toEqual([]);
  });
});
