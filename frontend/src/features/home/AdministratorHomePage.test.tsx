import { render, screen, waitFor, within } from "@testing-library/react";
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
  class: { id: "c1", name: "Judô Adulto" },
  title: null,
  unit: { id: A, name: "Barra" },
  modality: { id: "m1", name: "Judô" },
  teacher: { id: "t1", name: "Ana Souza" },
  activeStudents: 12,
  ...over,
});
const view = (over: Partial<AdministratorHomeData> = {}): AdministratorHomeData => ({
  activeStudents: 190,
  receivedCents: 2757000,
  overdueCents: 385500,
  overdueCount: 23,
  units: [
    { id: A, name: "Barra" },
    { id: B, name: "Tijuca" },
  ],
  lessonsToday: [
    lesson({ id: "x1", startsAt: "08:00", cancelled: true, class: { id: "c2", name: "Judô Kids" }, unit: { id: B, name: "Tijuca" } }),
    lesson({ id: "x2", startsAt: "12:00", class: null, title: "Seminário", activeStudents: 0 }),
    lesson({ id: "x3", startsAt: "19:00" }),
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
function setup(
  role = "ADMINISTRATOR",
  home: (url: URL) => Response | Promise<Response> = () => HttpResponse.json(view()),
  permissions: Record<string, string> = {},
) {
  queryClient.clear(); // cada abertura nova começa sem dado guardado
  calls.length = 0;
  coordinatorCalls.length = 0;
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    // Professor usa a moldura do portal (issue 789).
    portalShellOk,
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: { ...mockPermissions(role), ...permissions } })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: role === "COORDINATOR", units: reachable })),
    http.get("/api/v1/home/administrator", ({ request }) => {
      const url = new URL(request.url);
      calls.push(url.search);
      return home(url);
    }),
    http.get("/api/v1/home/coordinator", ({ request }) => {
      coordinatorCalls.push(new URL(request.url).search);
      return HttpResponse.json({ activeStudents: 0, receivedCents: 0, receivableCents: 0, overdueCents: 0, overdueCount: 0, units: [] });
    }),
    http.get("/api/v1/announcements/templates", () =>
      HttpResponse.json({ templates: { CANCELED_CLASS: { title: "Aula Cancelada", body: "Cancelada." }, GENERAL: { title: "Aviso Geral", body: "" }, EXTRA_CLASS: { title: "Aula Avulsa", body: "Aula extra." } } }),
    ),
    http.post("/api/v1/announcements/preview", () => HttpResponse.json({ recipients: 5, portal: 5, email: 4, channels: ["PORTAL"] })),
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
  it("CA1, CA7, CA9: saudação, data, aniversariantes e nada de sprint futura", async () => {
    setup();
    await ready();
    expect(screen.getByRole("heading", { name: /^Olá, Marcos$/i, level: 1 })).toBeInTheDocument();
    expect(screen.getByText("quarta-feira, 11 de novembro")).toBeInTheDocument();
    expect(screen.queryByText("Bem-vindo ao ctcore")).not.toBeInTheDocument();
    expect(calls).toHaveLength(1);
    expect(await screen.findByText("Aniversariantes", { exact: false })).toBeInTheDocument();
    const text = screen.getByRole("main").textContent ?? "";
    for (const absent of ["Primeiros passos", "Experimentais", "Assinatura", "Em breve"]) expect(text).not.toContain(absent);
  });

  it("CA6: os três números e os atalhos de Recebido no mês e Em atraso", async () => {
    const user = userEvent.setup();
    setup();
    await ready();
    expect(within(stat("Alunos Ativos")).getByText("190")).toBeInTheDocument();
    expect(within(stat("Recebido no Mês")).getByText(/R\$\s27\.570,00/)).toBeInTheDocument();
    expect(within(stat("Em Atraso")).getByText(/R\$\s3\.855,00/)).toBeInTheDocument();
    expect(within(stat("Em Atraso")).getByRole("link", { name: /^23 cobranças$/i })).toHaveAttribute("href", "/cobrancas/atrasados");
    await user.click(within(stat("Recebido no Mês")).getByRole("link"));
    expect(screen.getByTestId("where")).toHaveTextContent("/cobrancas/recebimentos");
  });

  it("CA6: atraso zero não é link", async () => {
    setup("ADMINISTRATOR", () => HttpResponse.json(view({ overdueCount: 0, overdueCents: 0 })));
    await ready();
    expect(within(stat("Em Atraso")).queryByRole("link")).toBeNull();
    expect(within(stat("Em Atraso")).getByText("nenhuma cobrança")).toBeInTheDocument();
  });

  it("CA4: aulas na ordem do servidor, selo Cancelada e nome da unidade com mais de uma unidade", async () => {
    setup();
    await ready();
    const items = within(screen.getByRole("region", { name: /^Aulas de hoje$/i })).getAllByRole("listitem");
    expect(items.map((i) => i.textContent?.slice(0, 5))).toEqual(["08:00", "12:00", "19:00"]);
    expect(within(row("Judô Kids")).getByText("Cancelada")).toBeInTheDocument();
    expect(within(row("Judô Kids")).getByText("Tijuca")).toBeInTheDocument();
    expect(within(row("Seminário")).getByText("Alunos: 0")).toBeInTheDocument();
    expect(within(row("Judô Adulto")).getByText("Alunos: 12")).toBeInTheDocument();
    expect(within(row("Judô Adulto")).getByText("Ana Souza")).toBeInTheDocument();
  });

  it("CA8: com uma unidade escolhida, a chamada leva unitId e a aula não traz o nome da unidade", async () => {
    localStorage.setItem("ctcore.unitScope.l1", A);
    setup("ADMINISTRATOR", () => HttpResponse.json(view({ units: [{ id: A, name: "Barra" }], lessonsToday: [lesson({})] })));
    await ready();
    expect(calls).toEqual([`?unitId=${A}`]);
    expect(within(row("Judô Adulto")).queryByText("Barra")).toBeNull();
  });

  it("CA5: Avisar turma abre o comunicado da turma, da aula cancelada e da avulsa", async () => {
    const user = userEvent.setup();
    setup();
    await ready();
    await user.click(within(row("Judô Adulto")).getByRole("button", { name: /^Avisar Turma$/i }));
    let dialog = await screen.findByRole("dialog", { name: /^Avisar Turma$/i }, { timeout: 5000 });
    expect(await within(dialog).findByLabelText("Tipo", undefined, { timeout: 5000 })).toHaveValue("GENERAL");
    await user.click(within(dialog).getByRole("button", { name: /^Fechar$/i }));
    await user.click(within(row("Judô Kids")).getByRole("button", { name: /^Avisar Turma$/i }));
    dialog = await screen.findByRole("dialog", { name: /^Avisar Turma$/i }, { timeout: 5000 });
    expect(await within(dialog).findByLabelText("Tipo", undefined, { timeout: 5000 })).toHaveValue("CANCELED_CLASS");
    await user.click(within(dialog).getByRole("button", { name: /^Fechar$/i }));
    await user.click(within(row("Seminário")).getByRole("button", { name: /^Avisar Turma$/i }));
    dialog = await screen.findByRole("dialog", { name: /^Avisar Turma$/i }, { timeout: 5000 });
    expect(await within(dialog).findByLabelText("Tipo", undefined, { timeout: 5000 })).toHaveValue("EXTRA_CLASS");
  });

  it("CA5: sem a permissão de avisos, o botão não aparece", async () => {
    setup("ADMINISTRATOR", undefined, { ANNOUNCEMENTS: "NONE" });
    await ready();
    expect(screen.queryByRole("button", { name: /^Avisar Turma$/i })).toBeNull();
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

  it("sem aulas hoje, o quadro avisa", async () => {
    setup("ADMINISTRATOR", () => HttpResponse.json(view({ lessonsToday: [] })));
    await ready();
    expect(screen.getByText("Nenhuma aula hoje.")).toBeInTheDocument();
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
    setup();
    const region = await card();
    expect(within(region).getByText("Pagamento em Duplicidade")).toBeInTheDocument();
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
    expect(within(await card()).getByRole("button", { name: /tentar/i })).toBeInTheDocument();
    first.unmount();
    for (const answer of [HttpResponse.json({ items: [] }), HttpResponse.json({}, { status: 403 })]) {
      server.use(http.get("/api/v1/billing/payment-cases", () => answer.clone()));
      const view = setup();
      await ready();
      await waitFor(() => expect(screen.queryByRole("region", { name: "Precisa de Atenção" })).not.toBeInTheDocument());
      view.unmount();
    }
  });
});
