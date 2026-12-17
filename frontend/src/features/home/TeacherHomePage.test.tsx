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
import type { TeacherHomeData, TeacherHomeLesson } from "./TeacherHomePage";

// RF-INI-03: Início do Professor com o MSW.
const A = "00000000-0000-0000-0000-0000000013a1";
const student = (id: string, name: string) => ({ id, name, photoUrl: null, belt: "Azul", beltColor: "#1D4ED8", beltSecondaryColor: null, degree: 2 });
const lesson = (over: Partial<TeacherHomeLesson>): TeacherHomeLesson => ({
  id: "l1",
  day: "TODAY",
  date: "2026-11-11",
  startsAt: "19:00",
  endsAt: "20:00",
  cancelled: false,
  class: { id: "c1", name: "Judô Adulto" },
  title: null,
  unit: { id: A, name: "Barra" },
  modality: { id: "m1", name: "Judô" },
  substitute: false,
  replaces: null,
  canOpen: true,
  activeStudents: 2,
  students: [student("s1", "Ana Souza"), student("s2", "Bruno Lima")],
  ...over,
});
const view = (over: Partial<TeacherHomeData> = {}): TeacherHomeData => ({
  lessons: [
    lesson({ id: "x1", startsAt: "07:00", class: null, title: "Seminário", activeStudents: 0, students: [] }),
    lesson({ id: "x2", startsAt: "08:00", cancelled: true, class: { id: "c2", name: "Judô Kids" }, activeStudents: 3, students: [] }),
    lesson({ id: "x3", startsAt: "19:00" }),
    lesson({ id: "x4", day: "TOMORROW", date: "2026-11-12", startsAt: "18:00", class: { id: "c3", name: "Boxe Noturno" }, substitute: true, replaces: { id: "t9", name: "João Titular" }, canOpen: false, students: [student("s3", "Carla Dias")], activeStudents: 1 }),
  ],
  unitCount: 1,
  ...over,
});

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.example", name: "Marcos Leão" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [A] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});

function Where() {
  const l = useLocation();
  return <span data-testid="where">{l.pathname + l.search}</span>;
}

const calls: string[] = [];
function setup(
  role = "TEACHER",
  home: () => Response | Promise<Response> = () => HttpResponse.json(view()),
  permissions: Record<string, string> = {},
) {
  queryClient.clear(); // cada abertura nova começa sem dado guardado
  calls.length = 0;
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    // Professor usa a moldura do portal (issue 789).
    portalShellOk,
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: { ...mockPermissions(role), ...permissions } })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: false, units: [{ id: A, name: "Barra", shortName: "barra" }] })),
    http.get("/api/v1/home/teacher", () => {
      calls.push("teacher");
      return home();
    }),
    http.get("/api/v1/home/coordinator", () => HttpResponse.json({ activeStudents: 0, receivedCents: 0, receivableCents: 0, overdueCents: 0, overdueCount: 0, units: [] })),
    http.get("/api/v1/home/administrator", () => HttpResponse.json({ activeStudents: 0, receivedCents: 0, overdueCents: 0, overdueCount: 0, units: [], lessonsToday: [] })),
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
const ready = () => screen.findByRole("heading", { name: /^Hoje$/i, level: 2 }, { timeout: 5000 });
const row = (text: string) => screen.getByText(text).closest("li") as HTMLElement;

// Quarta-feira, 11/11/2026, meio-dia em São Paulo.
beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-11T15:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("TeacherHomePage (RF-INI-03)", () => {
  it("CA1, CA9: saudação, data, Hoje, Amanhã, aniversariantes e nada de sprint futura", async () => {
    setup();
    await ready();
    expect(screen.getByRole("heading", { name: /^Olá, Marcos$/i, level: 1 })).toBeInTheDocument();
    expect(screen.getByText("quarta-feira, 11 de novembro")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^Amanhã$/i, level: 2 })).toBeInTheDocument();
    expect(screen.queryByText("Bem-vindo ao ctcore")).not.toBeInTheDocument();
    expect(await screen.findByText("Aniversariantes", { exact: false })).toBeInTheDocument();
    const text = screen.getByRole("main").textContent ?? "";
    for (const absent of ["Precisa de atenção", "Experimental", "Bloqueado", "Assinatura", "Primeiros passos", "Em breve"]) expect(text).not.toContain(absent);
  });

  it("CA2: aulas na ordem do servidor, dividas em Hoje e Amanhã, com contagem de alunos", async () => {
    setup();
    await ready();
    const today = screen.getByRole("heading", { name: /^Hoje$/i }).closest("section") as HTMLElement;
    const names = within(today).getAllByText(/Seminário|Judô Kids|Judô Adulto/).map((n) => n.textContent);
    expect(names).toEqual(["Seminário", "Judô Kids", "Judô Adulto"]);
    expect(within(row("Judô Adulto")).getByText("2 alunos")).toBeInTheDocument();
    const tomorrow = screen.getByRole("heading", { name: /^Amanhã$/i }).closest("section") as HTMLElement;
    expect(within(tomorrow).getByText("Boxe Noturno")).toBeInTheDocument();
  });

  it("CA4: aula cancelada tem o selo e não tem lista", async () => {
    setup();
    await ready();
    const kids = row("Judô Kids");
    expect(within(kids).getByText("Cancelada")).toBeInTheDocument();
    expect(within(kids).queryByRole("list")).not.toBeInTheDocument();
  });

  it("CA6, CA7: substituição traz o selo e o titular, e sem canOpen não há atalho", async () => {
    setup();
    await ready();
    const sub = row("Boxe Noturno");
    expect(within(sub).getByText("Substituição")).toBeInTheDocument();
    expect(within(sub).getByText("Você substitui João Titular")).toBeInTheDocument();
    expect(within(sub).queryByRole("link", { name: /^Abrir a aula$/i })).not.toBeInTheDocument();
    expect(within(row("Judô Adulto")).getByRole("link", { name: /^Abrir a aula$/i })).toHaveAttribute("href", "/agenda/aulas/x3");
  });

  it("CA7: Abrir a aula leva ao painel da aula", async () => {
    const user = userEvent.setup();
    setup();
    await ready();
    await user.click(within(row("Judô Adulto")).getByRole("link", { name: /^Abrir a aula$/i }));
    expect(screen.getByTestId("where")).toHaveTextContent("/agenda/aulas/x3");
  });

  it("CA8: o nome do aluno é link para a ficha só com STUDENT_RECORD", async () => {
    setup("TEACHER", undefined, { STUDENT_RECORD: "ALL" });
    await ready();
    expect(within(row("Judô Adulto")).getByRole("link", { name: /^Ana Souza$/i })).toHaveAttribute("href", "/agenda/aulas/x3/alunos/s1");
  });

  it("CA8: sem STUDENT_RECORD o nome não é link e há o aviso", async () => {
    setup("TEACHER", undefined, { STUDENT_RECORD: "NONE" });
    await ready();
    const r = row("Judô Adulto");
    expect(within(r).getByText("Ana Souza")).toBeInTheDocument();
    expect(within(r).queryByRole("link", { name: /^Ana Souza$/i })).not.toBeInTheDocument();
    expect(within(r).getByText("A ficha do aluno não abre sem a permissão.")).toBeInTheDocument();
  });

  it("a unidade só aparece com mais de uma; a lista mostra 5 e Ver todos", async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 7 }, (_, i) => student(`m${i}`, `Aluno ${i}`));
    setup("TEACHER", () => HttpResponse.json(view({ unitCount: 2, lessons: [lesson({ id: "z", students: many, activeStudents: 7 })] })));
    await ready();
    const r = row("Judô Adulto");
    expect(within(r).getByText("Barra")).toBeInTheDocument();
    expect(within(r).queryByText("Aluno 6")).not.toBeInTheDocument();
    await user.click(within(r).getByRole("button", { name: /^Ver os 7$/i }));
    expect(within(r).getByText("Aluno 6")).toBeInTheDocument();
  });

  it("com uma unidade só, o nome dela não aparece", async () => {
    setup();
    await ready();
    expect(within(row("Judô Adulto")).queryByText("Barra")).not.toBeInTheDocument();
  });

  it("CA1: Coordenador e Administrador não chamam a rota nova", async () => {
    const { unmount } = setup("COORDINATOR");
    await screen.findByRole("heading", { name: /^Olá, Marcos$/i, level: 1 });
    expect(calls).toEqual([]);
    unmount();
    setup("ADMINISTRATOR");
    await screen.findByRole("heading", { name: /^Olá, Marcos$/i, level: 1 });
    expect(calls).toEqual([]);
  });

  it("CA11: carregando enquanto a rota demora", async () => {
    setup("TEACHER", async () => {
      await delay("infinite");
      return HttpResponse.json(view());
    });
    await waitFor(() => expect(screen.getByText(/^Carregando/)).toBeInTheDocument());
    expect(screen.queryByRole("heading", { name: /^Hoje$/i })).not.toBeInTheDocument();
  });

  it("CA11: erro com Tentar de novo, que refaz a chamada", async () => {
    const user = userEvent.setup();
    let fail = true;
    setup("TEACHER", () => (fail ? HttpResponse.json({ code: "INTERNAL", message: "x" }, { status: 500 }) : HttpResponse.json(view())));
    // O cartão de aniversariantes também falha; só com os dois erros na tela o [0] é o da lista de aulas.
    await waitFor(() => expect(screen.getAllByRole("button", { name: /^Tentar de Novo$/i })).toHaveLength(2));
    const retry = screen.getAllByRole("button", { name: /^Tentar de Novo$/i })[0];
    const before = calls.length;
    fail = false;
    await user.click(retry);
    await ready();
    expect(calls.length).toBeGreaterThan(before);
  });

  it("CA11: sem aula hoje nem amanhã mostra o vazio e mantém os aniversariantes", async () => {
    setup("TEACHER", () => HttpResponse.json(view({ lessons: [], unitCount: 0 })));
    expect(await screen.findByText("Nenhuma aula hoje nem amanhã")).toBeInTheDocument();
    expect(await screen.findByText("Aniversariantes", { exact: false })).toBeInTheDocument();
  });

  it("um dia sem aula avisa só nele", async () => {
    setup("TEACHER", () => HttpResponse.json(view({ lessons: [lesson({})] })));
    await ready();
    expect(screen.getByText("Nenhuma aula amanhã.")).toBeInTheDocument();
  });

  it("CA11: 403 mostra o sem permissão", async () => {
    setup("TEACHER", () => HttpResponse.json({ code: "FORBIDDEN", message: "x" }, { status: 403 }));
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
