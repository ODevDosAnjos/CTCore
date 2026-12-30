import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { MemoryRouter, useLocation } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { portalShellOk } from "@/test/portalShell";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { AdministratorHomeData, AdministratorHomeLesson } from "./AdministratorHomePage";

// RF-INI-02: Início do Administrador com o MSW de duas unidades.
const A = "00000000-0000-0000-0000-0000000012a1";
const B = "00000000-0000-0000-0000-0000000012a2";
const reachable = [
  { id: A, name: "Barra", shortName: "barra" },
  { id: B, name: "Tijuca", shortName: "tijuca" },
];
const lesson = (over: Partial<AdministratorHomeLesson>): AdministratorHomeLesson => ({
  id: "l1",
  date: "2026-11-11",
  startsAt: "19:00",
  endsAt: "20:00",
  cancelled: false,
  status: "SCHEDULED",
  class: { id: "c1", name: "Judô Adulto" },
  title: null,
  unit: { id: A, name: "Barra" },
  modality: { id: "m1", name: "Judô" },
  teacher: { id: "t1", name: "Ana Souza" },
  activeStudents: 12,
  ...over,
});
const unit = (id: string, name: string, over: Partial<AdministratorHomeData["units"][number]> = {}) => ({
  id, name, overdueCount: 0, pendingProofs: 0, blockingSoonCount: 0, openRequests: 0, termPendingCount: 0, incompleteCount: 0, emailProblemCount: 0, classesWithoutHeadCount: 0, ...over,
});
const view = (over: Partial<AdministratorHomeData> = {}): AdministratorHomeData => ({
  receivedTodayCents: 54000,
  refundedTodayCents: 0,
  receivedTodayCount: 3,
  dueTodayCents: 80000,
  dueTodayCount: 4,
  termPendingCount: 0,
  incompleteCount: 1,
  emailProblemCount: 0,
  units: [unit(A, "Barra", { overdueCount: 17, pendingProofs: 2, blockingSoonCount: 1, incompleteCount: 1 }), unit(B, "Tijuca", { overdueCount: 6, openRequests: 2, incompleteCount: 1 })],
  lessonsToday: [
    lesson({ id: "x1", startsAt: "08:00", cancelled: true, status: "CANCELLED", class: { id: "c2", name: "Judô Kids" }, unit: { id: B, name: "Tijuca" } }),
    lesson({ id: "x2", startsAt: "12:00", status: "COMPLETED", class: null, title: "Seminário", activeStudents: 0 }),
    lesson({ id: "x3", startsAt: "22:00", status: "IN_PROGRESS" }),
    lesson({ id: "x4", startsAt: "23:00", class: { id: "c3", name: "Judô Noite" } }),
  ],
  ...over,
});

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.example", name: "Marcos Leão" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [A, B] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});

function Where() {
  const l = useLocation();
  return <span data-testid="where">{l.pathname + l.search}</span>;
}

const calls: string[] = [];
const coordinatorCalls: string[] = [];
const passos = (done: boolean) => HttpResponse.json({ steps: [{ id: "STUDENTS", done, unitId: done ? null : A }] });
function setup(role = "ADMINISTRATOR", home: (url: URL) => Response | Promise<Response> = () => HttpResponse.json(view()), gettingStarted: () => Response = () => passos(false)) {
  queryClient.clear(); // cada abertura nova começa sem dado guardado
  calls.length = 0;
  coordinatorCalls.length = 0;
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    // Professor usa a moldura do portal (issue 789).
    portalShellOk,
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: role === "COORDINATOR", units: reachable })),
    http.get("/api/v1/home/administrator", ({ request }) => {
      const url = new URL(request.url);
      calls.push(url.search);
      return home(url);
    }),
    http.get("/api/v1/home/getting-started", gettingStarted),
    http.get("/api/v1/home/coordinator", ({ request }) => {
      coordinatorCalls.push(new URL(request.url).search);
      return HttpResponse.json({ activeStudents: 0, receivedCents: 0, receivableCents: 0, overdueCents: 0, overdueCount: 0, units: [] });
    }),
    http.get("/api/v1/students/birthdays", () => HttpResponse.json([{ id: "s1", name: "Ana Souza", photoUrl: null, age: 35, ageRange: null, registeredUnit: { id: A, name: "Barra" } }])),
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
const ready = () => screen.findByRole("heading", { name: /^Aulas de hoje$/i, level: 2 });
const stat = (label: string) => screen.getByText(label, { selector: "p" }).parentElement as HTMLElement;
const row = (text: string) => screen.getByText(text).closest("li") as HTMLElement;

// Quarta-feira, 11/11/2026, meio-dia em São Paulo.
beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-11T15:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("AdministratorHomePage (RF-INI-02)", () => {
  it("#1185 CA2: turmas sem professor ativo entram no Precisa de Atenção e abrem a lista filtrada", async () => {
    const user = userEvent.setup();
    setup("ADMINISTRATOR", () => HttpResponse.json(view({ units: [unit(A, "Barra", { classesWithoutHeadCount: 1 }), unit(B, "Tijuca")] })));
    await ready();
    await user.click(screen.getByRole("button", { name: "Turmas sem professor ativo: 1" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/turmas?withoutActiveHead=true");
  });

  it("CA7, CA9: saudação, data, ordem da tela e aniversariantes numa linha", async () => {
    setup();
    await ready();
    expect(screen.getByRole("heading", { name: /^Olá, Marcos$/i, level: 1 })).toBeInTheDocument();
    expect(screen.getByText("quarta-feira, 11 de novembro")).toBeInTheDocument();
    expect(calls).toHaveLength(1);
    expect(await screen.findByText("Aniversariantes de hoje: Ana Souza (35 anos)")).toBeInTheDocument();
    const text = screen.getByRole("main").textContent ?? "";
    const at = ["Precisa de Atenção", "Primeiros Passos", "Recebido Hoje", "Vencem Hoje", "Aulas Hoje", "Aulas de Hoje", "Aniversariantes de hoje"].map((s) => text.indexOf(s));
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(at).not.toContain(-1);
    for (const absent of ["Alunos Ativos", "Recebido no Mês", "Em Atraso", "Experimentais"]) expect(text).not.toContain(absent);
  });

  it("CA17 (#1182): aula de hoje sem professor mostra Professor a Definir", async () => {
    setup("ADMINISTRATOR", () => HttpResponse.json(view({ lessonsToday: [lesson({ teacher: null })] })));
    await ready();
    expect(within(row("Judô Adulto")).getByText("Professor a Definir")).toBeInTheDocument();
  });

  it("RF-CAD-05: com tudo feito o cartão não aparece; o erro nele não derruba o Início e tem nova tentativa", async () => {
    setup("ADMINISTRATOR", undefined, () => passos(true));
    await ready();
    expect(screen.queryByRole("region", { name: "Primeiros Passos" })).not.toBeInTheDocument();
    cleanup();

    server.use(http.get("/api/v1/billing/payment-cases", () => HttpResponse.json({ items: [] })));
    let fail = true;
    const user = userEvent.setup();
    setup("ADMINISTRATOR", undefined, () => (fail ? HttpResponse.json({ code: "X" }, { status: 500 }) : passos(false)));
    await ready();
    const retry = await screen.findByRole("button", { name: "Tentar de Novo" });
    expect(screen.getByText("Recebido Hoje")).toBeInTheDocument();
    fail = false;
    await user.click(retry);
    expect(await screen.findByRole("link", { name: "Cadastrar alunos" })).toHaveAttribute("href", "/alunos/nova-matricula");
  });

  it("CA4: grupos com contagem, sem os zerados e sem vencimentos de hoje; total abre a lista filtrada", async () => {
    const user = userEvent.setup();
    setup();
    await ready();
    const card = within(screen.getByRole("region", { name: "Precisa de Atenção" }));
    expect(card.queryByText("Vencimentos de hoje")).toBeNull();
    expect(card.queryByText("Termos pendentes")).toBeNull();
    // Aluno nas duas unidades: o total vem do servidor, não da soma.
    expect(card.getByRole("button", { name: "Cadastros incompletos: 1" })).toBeInTheDocument();
    expect(card.getByRole("button", { name: "Cobranças em atraso: 23" })).toBeInTheDocument();
    await user.click(card.getByRole("button", { name: "Bloqueios nos próximos 5 dias: 1" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/cobrancas/atrasados?faixa=BLOCKING_SOON");
  });

  it("CA4: o número da unidade muda o menu e abre a lista", async () => {
    const user = userEvent.setup();
    setup();
    await ready();
    await user.click(screen.getByRole("button", { name: "Pedidos do portal, Tijuca: 2" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/pedidos");
    expect(localStorage.getItem("ctcore.unitScope.l1")).toBe(B);
  });

  it("CA4: com uma unidade não há números por unidade; sem grupo nem caso, o cartão não aparece", async () => {
    server.use(http.get("/api/v1/billing/payment-cases", () => HttpResponse.json({ items: [] })));
    const first = setup("ADMINISTRATOR", () => HttpResponse.json(view({ units: [unit(A, "Barra", { overdueCount: 3 })], incompleteCount: 0 })));
    await ready();
    expect(screen.getByRole("button", { name: "Cobranças em atraso: 3" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /, Barra: / })).toBeNull();
    first.unmount();
    setup("ADMINISTRATOR", () => HttpResponse.json(view({ units: [unit(A, "Barra")], incompleteCount: 0 })));
    await ready();
    await waitFor(() => expect(screen.queryByRole("region", { name: "Precisa de Atenção" })).not.toBeInTheDocument());
  });

  it("R4, R5: recebido hoje leva a Recebimentos e vencem hoje à lista filtrada", async () => {
    const user = userEvent.setup();
    setup();
    await ready();
    expect(within(stat("Recebido Hoje")).getByText(/R\$\s540,00/)).toBeInTheDocument();
    expect(within(stat("Recebido Hoje")).getByRole("link", { name: "3 pagamentos" })).toHaveAttribute("href", "/cobrancas/recebimentos");
    expect(within(stat("Vencem Hoje")).getByText(/R\$\s800,00/)).toBeInTheDocument();
    await user.click(within(stat("Vencem Hoje")).getByRole("link", { name: "4 mensalidades" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/cobrancas?quick=DUE_TODAY&type=MONTHLY");
  });

  it("1265: sem devolução hoje a nota é só a contagem; com ela, o recebido vem líquido (pode ser negativo) e a nota diz o devolvido", async () => {
    setup();
    await ready();
    expect(screen.queryByText(/Devolvido/)).toBeNull();
    cleanup();
    setup("ADMINISTRATOR", () => HttpResponse.json(view({ receivedTodayCents: -10000, refundedTodayCents: 15000 })));
    await ready();
    expect(stat("Recebido Hoje")).toHaveTextContent(/-R\$\s100,00.*3 pagamentos · Devolvido: R\$\s150,00/);
    expect(within(stat("Recebido Hoje")).getByRole("link", { name: "3 pagamentos" })).toHaveAttribute("href", "/cobrancas/recebimentos");
  });

  it("CA5: situações, contagem sem a cancelada, próxima aula e Abrir Agenda, sem Avisar Turma", async () => {
    const user = userEvent.setup();
    setup();
    await ready();
    const items = within(screen.getByRole("region", { name: /^Aulas de hoje$/i })).getAllByRole("listitem");
    expect(items.map((i) => i.textContent?.slice(0, 5))).toEqual(["08:00", "12:00", "22:00", "23:00"]);
    for (const [name, status] of [["Judô Kids", "Cancelada"], ["Seminário", "Concluída"], ["Judô Adulto", "Em Andamento"], ["Judô Noite", "Agendada"]]) {
      expect(within(row(name)).getByText(status)).toBeInTheDocument();
    }
    expect(within(row("Judô Kids")).getByText("Tijuca")).toBeInTheDocument();
    expect(within(row("Seminário")).getByText("Alunos: 0")).toBeInTheDocument();
    expect(within(row("Judô Adulto")).getByText("Ana Souza")).toBeInTheDocument();
    expect(within(stat("Aulas Hoje")).getByText("3")).toBeInTheDocument();
    expect(within(stat("Aulas Hoje")).getByText("A próxima começa às 23:00")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Avisar Turma/i })).toBeNull();
    await user.click(screen.getByRole("link", { name: "Abrir Agenda" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/agenda");
  });

  it("CA5: sem aula a iniciar, sem a nota da próxima", async () => {
    setup("ADMINISTRATOR", () => HttpResponse.json(view({ lessonsToday: [lesson({ status: "COMPLETED" })] })));
    await ready();
    expect(screen.queryByText(/A próxima começa/)).toBeNull();
  });

  it("CA6: sem aula hoje não há cartão nem quadro de aulas", async () => {
    setup("ADMINISTRATOR", () => HttpResponse.json(view({ lessonsToday: [] })));
    expect(await screen.findByText("Recebido Hoje")).toBeInTheDocument();
    expect(screen.queryByText("Aulas Hoje")).toBeNull();
    expect(screen.queryByRole("heading", { name: /^Aulas de hoje$/i })).toBeNull();
  });

  it("com uma unidade escolhida, a chamada leva unitId e a aula não traz o nome da unidade", async () => {
    localStorage.setItem("ctcore.unitScope.l1", A);
    setup("ADMINISTRATOR", () => HttpResponse.json(view({ units: [unit(A, "Barra")], lessonsToday: [lesson({})] })));
    await ready();
    expect(calls).toEqual([`?unitId=${A}`]);
    expect(within(row("Judô Adulto")).queryByText("Barra")).toBeNull();
  });

  it("CA1: Coordenador e Professor não chamam a rota nova", async () => {
    const { unmount } = setup("COORDINATOR");
    await screen.findByRole("heading", { name: /^Olá, Marcos$/i, level: 1 });
    expect(calls).toEqual([]);
    unmount();
    setup("TEACHER");
    expect(await screen.findByRole("heading", { name: /^Olá/, level: 1 })).toBeInTheDocument();
    expect(calls).toEqual([]);
  });

  it("CA11: carregando enquanto a rota demora", async () => {
    setup("ADMINISTRATOR", async () => {
      await delay("infinite");
      return HttpResponse.json(view());
    });
    expect(await screen.findByText("Carregando…")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /^Aulas de hoje$/i })).not.toBeInTheDocument();
  });

  it("CA11: erro com Tentar de novo, que refaz a chamada", async () => {
    const user = userEvent.setup();
    server.use(http.get("/api/v1/billing/payment-cases", () => HttpResponse.json({ items: [] })));
    let fail = true;
    setup("ADMINISTRATOR", () => (fail ? HttpResponse.json({ code: "INTERNAL", message: "x" }, { status: 500 }) : HttpResponse.json(view())));
    const retry = await screen.findByRole("button", { name: /^Tentar de Novo$/i });
    const before = calls.length;
    fail = false;
    await user.click(retry);
    await ready();
    expect(calls.length).toBeGreaterThan(before);
  });

  it("CA11: sem unidade no alcance mostra o vazio", async () => {
    setup("ADMINISTRATOR", () => HttpResponse.json(view({ units: [], lessonsToday: [] })));
    expect(await screen.findByText("Nenhuma unidade ativa")).toBeInTheDocument();
  });

  it("CA11: 403 mostra o sem permissão", async () => {
    setup("ADMINISTRATOR", () => HttpResponse.json({ code: "FORBIDDEN", message: "x" }, { status: 403 }));
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA11: sem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    const { container } = setup();
    await ready();
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("Precisa de Atenção (RN-PAG-19)", () => {
  const card = () => screen.findByRole("region", { name: "Precisa de Atenção" });

  it("CA9: mostra cada tipo com o que fazer e o caminho; resolve dizendo o que foi feito e o cartão some", async () => {
    const user = userEvent.setup();
    let items = [
      { id: "p1", kind: "DUPLICATE", student: { id: "s1", name: "Ana Souza" }, chargeId: "c1", reference: "Judô · nov/2026", unit: { id: A, name: "Barra" }, amountCents: 20000, method: "PIX", detectedAt: "2026-11-10T13:00:00Z", providerId: "sim-1", canResolve: true },
      { id: "p2", kind: "UNMATCHED", student: { id: "s2", name: "Bruno Lima" }, chargeId: "c2", reference: "Kimono", unit: { id: A, name: "Barra" }, amountCents: 15000, method: "PIX", detectedAt: "2026-11-10T13:00:00Z", providerId: "sim-2", canResolve: false },
    ];
    const sent: unknown[] = [];
    server.use(
      http.get("/api/v1/billing/payment-cases", () => HttpResponse.json({ items })),
      http.post("/api/v1/billing/payment-cases/p1/resolve", async ({ request }) => {
        sent.push(await request.json());
        items = [];
        return new HttpResponse(null, { status: 204 });
      }),
    );
    // Sem grupo de atenção, o cartão some junto com o último caso.
    setup("ADMINISTRATOR", () => HttpResponse.json(view({ units: [unit(A, "Barra")], incompleteCount: 0 })));
    const region = await card();
    expect(await within(region).findByText("Pagamento em Duplicidade")).toBeInTheDocument();
    expect(within(region).getByText("Pagamento sem Baixa")).toBeInTheDocument();
    // R7: com duas ações, abrir a cobrança fica no "⋯"; com uma só, fica visível.
    expect(within(region).queryByRole("link", { name: "Abrir Cobrança de Ana Souza" })).not.toBeInTheDocument();
    expect(within(region).getByRole("link", { name: "Abrir Cobrança de Bruno Lima" })).toHaveAttribute("href", "/cobrancas/c2");
    await user.click(within(region).getByRole("button", { name: "Ações de Ana Souza" }));
    expect(screen.getByRole("menuitem", { name: "Abrir Cobrança" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(within(region).queryByRole("button", { name: "Marcar Como Resolvido: Bruno Lima" })).not.toBeInTheDocument();
    expect(await axeViolations(region)).toEqual([]);

    await user.click(within(region).getByRole("button", { name: "Marcar Como Resolvido: Ana Souza" }));
    const dialog = screen.getByRole("dialog", { name: "Marcar Como Resolvido" });
    const confirm = within(dialog).getByRole("button", { name: "Sim, Marcar Como Resolvido" });
    expect(confirm).toBeDisabled();
    expect(within(dialog).queryByLabelText("Dei baixa na cobrança certa")).not.toBeInTheDocument();
    await user.click(within(dialog).getByLabelText("Usei como crédito"));
    await user.click(confirm);
    await waitFor(() => expect(screen.queryByRole("region", { name: "Precisa de Atenção" })).not.toBeInTheDocument());
    expect(sent).toEqual([{ resolution: "CREDITED" }]);
  });

  it("CA9: erro mostra tentar de novo; sem permissão ou sem caso, o cartão não aparece", async () => {
    server.use(http.get("/api/v1/billing/payment-cases", () => HttpResponse.json({}, { status: 500 })));
    const first = setup();
    expect(await within(await card()).findByRole("button", { name: /tentar/i })).toBeInTheDocument();
    first.unmount();
    for (const answer of [HttpResponse.json({ items: [] }), HttpResponse.json({}, { status: 403 })]) {
      server.use(http.get("/api/v1/billing/payment-cases", () => answer.clone()));
      // Sem grupo de atenção, o cartão depende só dos casos.
      const screenOf = setup("ADMINISTRATOR", () => HttpResponse.json(view({ units: [unit(A, "Barra")], incompleteCount: 0 })));
      await ready();
      await waitFor(() => expect(screen.queryByRole("region", { name: "Precisa de Atenção" })).not.toBeInTheDocument());
      screenOf.unmount();
    }
  });
});
