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
import type { TeacherHomeData, TeacherHomeLesson, TeacherHomeWeekLesson } from "./TeacherHomePage";

// RF-INI-03: Início do Professor com o MSW.
const A = "00000000-0000-0000-0000-0000000013a1";
const student = (id: string, name: string) => ({ id, name, photoUrl: null, belt: "Azul", beltColor: "#1D4ED8", beltSecondaryColor: null, degree: 2 });
const week = (over: Partial<TeacherHomeWeekLesson>): TeacherHomeWeekLesson => ({
  id: "w1",
  date: "2026-11-11",
  startsAt: "07:00",
  endsAt: "08:00",
  cancelled: false,
  class: { id: "c2", name: "Judô Kids · Seg e Qua 7h" },
  title: null,
  unit: { id: A, name: "Barra" },
  modality: { id: "m1", name: "Judô" },
  substitute: false,
  replaces: null,
  canOpen: true,
  ...over,
});
const lesson = (over: Partial<TeacherHomeLesson> = {}): TeacherHomeLesson => ({
  ...week({ id: "x3", startsAt: "19:00", endsAt: "20:00", class: { id: "c1", name: "Judô Adulto · Seg e Qua 19h" } }),
  activeStudents: 2,
  students: [student("s1", "Ana Souza"), { ...student("s2", "Bruno Lima"), belt: null as unknown as string }],
  ...over,
});
const view = (over: Partial<TeacherHomeData> = {}): TeacherHomeData => ({
  next: lesson(),
  week: [
    week({ id: "x2", cancelled: true }),
    week({ id: "x4", date: "2026-11-12", startsAt: "18:00", class: { id: "c3", name: "Boxe Noturno" }, modality: { id: "m2", name: "Boxe" }, substitute: true, replaces: { id: "t9", name: "João Titular" }, canOpen: false }),
    week({ id: "x1", date: "2026-11-13", class: null, title: "Seminário" }),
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
  birthdays: () => Response = () => HttpResponse.json([{ id: "b1", name: "Lia Prado", photoUrl: null, age: 12, ageRange: null }]),
) {
  queryClient.clear(); // cada abertura nova começa sem dado guardado
  calls.length = 0;
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    // Professor usa a moldura do portal (issue 789).
    portalShellOk,
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: { ...mockPermissions(role), ...permissions } })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: false, units: [{ id: A, name: "Barra", shortName: "barra" }] })),
    http.get("/api/v1/students/birthdays", birthdays),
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
const ready = () => screen.findByRole("heading", { name: /^Sua Próxima Aula$/i, level: 2 }, { timeout: 5000 });
const region = (name: string) => screen.getByRole("region", { name });
const home = (data: Partial<TeacherHomeData>) => () => HttpResponse.json(view(data));

// Quarta-feira, 11/11/2026, meio-dia em São Paulo.
beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-11T15:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("TeacherHomePage (RF-INI-03)", () => {
  it("CA1: saudação, data e a próxima aula com dia, hora, turma sem horário, unidade, alunos e faixa", async () => {
    setup();
    await ready();
    expect(screen.getByRole("heading", { name: /^Olá, Marcos$/i, level: 1 })).toBeInTheDocument();
    expect(screen.getByText("quarta-feira, 11 de novembro")).toBeInTheDocument();
    const next = within(region("Sua Próxima Aula"));
    expect(next.getByText("Hoje · 19:00")).toBeInTheDocument();
    expect(next.getByText("Judô Adulto")).toBeInTheDocument();
    expect(next.getByText("Barra")).toBeInTheDocument();
    expect(next.getByText("2 alunos")).toBeInTheDocument();
    expect(next.getByText("Ana Souza")).toBeInTheDocument();
    expect(next.getByText("Azul")).toBeInTheDocument();
    expect(next.getByText("Sem graduação")).toBeInTheDocument(); // CA11
    await userEvent.setup().click(next.getByRole("link", { name: /^Abrir a Aula$/i }));
    expect(screen.getByTestId("where")).toHaveTextContent("/agenda/aulas/x3");
  });

  it.each([
    ["2026-11-12", "Amanhã · 19:00"],
    ["2026-11-18", "Qua, 18/11 · 19:00"],
  ])("CA2, CA3: próxima em %s aparece como %s", async (date, label) => {
    setup("TEACHER", home({ next: lesson({ date }), week: [] }));
    await ready();
    expect(within(region("Sua Próxima Aula")).getByText(label)).toBeInTheDocument();
    // CA3 e CA8: só fora dos 7 dias há a linha; dentro, a semana não aparece.
    expect(!!screen.queryByText("Nenhuma aula nos próximos 7 dias")).toBe(date === "2026-11-18");
    expect(screen.queryByRole("heading", { name: /^Sua Semana$/i })).not.toBeInTheDocument();
  });

  it("CA4: sem aula futura não há cartão, só a linha", async () => {
    setup("TEACHER", home({ next: null, week: [], unitCount: 0 }));
    expect(await screen.findByText("Nenhuma aula nos próximos 7 dias")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /^Sua Próxima Aula$/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/Nenhuma aula hoje/)).not.toBeInTheDocument();
  });

  it("CA5, CA7: a semana em ordem, sem repetir a destacada, com cancelada, ligação só quando pode abrir", async () => {
    setup();
    await ready();
    const rows = within(region("Sua Semana")).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining("Hoje · 07:00Judô Kids"),
      expect.stringContaining("Amanhã · 18:00Boxe Noturno"),
      expect.stringContaining("Sex, 13/11 · 07:00Seminário"),
    ]);
    expect(within(region("Sua Semana")).queryByText("Judô Adulto")).not.toBeInTheDocument();
    expect(within(rows[0]).getByText("Cancelada")).toBeInTheDocument();
    expect(within(rows[0]).getByRole("link")).toHaveAttribute("href", "/agenda/aulas/x2");
    expect(within(rows[1]).getByText("Substituição")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Você substitui João Titular")).toBeInTheDocument();
    expect(within(rows[1]).queryByRole("link")).not.toBeInTheDocument();
    expect(within(rows[0]).queryByText("Barra")).not.toBeInTheDocument();
  });

  it("CA7: com mais de uma unidade a linha diz a unidade", async () => {
    setup("TEACHER", home({ unitCount: 2 }));
    await ready();
    expect(within(region("Sua Semana")).getAllByText("Barra")).toHaveLength(3);
  });

  it("CA5: substituto em aula que não é de hoje não abre a aula e não vê alunos", async () => {
    setup("TEACHER", home({ next: lesson({ date: "2026-11-12", substitute: true, replaces: { id: "t9", name: "João Titular" }, canOpen: false, students: [] }) }), { STUDENT_RECORD: "ALL" });
    await ready();
    const next = within(region("Sua Próxima Aula"));
    expect(next.getByText("2 alunos")).toBeInTheDocument();
    expect(next.queryByText("Ana Souza")).not.toBeInTheDocument();
    expect(next.queryByRole("button", { name: /^Ver os/i })).not.toBeInTheDocument();
    expect(next.queryByRole("link")).not.toBeInTheDocument();
    expect(next.getByText("Substituição")).toBeInTheDocument();
    expect(next.getByText("Você substitui João Titular")).toBeInTheDocument();
  });

  it("CA6: mostra 5 alunos e Ver os 7", async () => {
    const many = Array.from({ length: 7 }, (_, i) => student(`m${i}`, `Aluno ${i}`));
    setup("TEACHER", home({ next: lesson({ students: many, activeStudents: 7 }) }));
    await ready();
    expect(screen.queryByText("Aluno 5")).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: /^Ver os 7$/i }));
    expect(screen.getByText("Aluno 6")).toBeInTheDocument();
  });

  it("CA9: aniversariantes numa linha", async () => {
    setup();
    await ready();
    expect(await screen.findByText("Aniversariantes de hoje: Lia Prado (12 anos)")).toBeInTheDocument();
  });

  it.each([
    ["vazio", () => HttpResponse.json([])],
    ["403", () => HttpResponse.json({ code: "FORBIDDEN", message: "x" }, { status: 403 })],
  ])("CA9: aniversariantes %s não mostram nada", async (_n, birthdays) => {
    let asked = false;
    setup("TEACHER", undefined, {}, () => {
      asked = true;
      return birthdays();
    });
    await ready();
    await waitFor(() => expect(asked).toBe(true));
    expect(screen.queryByText(/Aniversariantes/)).not.toBeInTheDocument();
    expect(screen.queryByText("Você Não Tem Acesso")).not.toBeInTheDocument();
  });

  it("CA9: falha nos aniversariantes mostra Tentar de Novo", async () => {
    setup("TEACHER", undefined, {}, () => HttpResponse.json({ code: "INTERNAL", message: "x" }, { status: 500 }));
    await ready();
    expect(await screen.findByRole("button", { name: /^Tentar de Novo$/i })).toBeInTheDocument();
  });

  it("CA10: com STUDENT_RECORD o nome leva à ficha", async () => {
    setup("TEACHER", undefined, { STUDENT_RECORD: "ALL" });
    await ready();
    expect(await screen.findByRole("link", { name: /^Ana Souza$/i })).toHaveAttribute("href", "/agenda/aulas/x3/alunos/s1");
  });

  it("CA10: sem STUDENT_RECORD o nome é texto e não há aviso", async () => {
    setup("TEACHER", undefined, { STUDENT_RECORD: "NONE" });
    await ready();
    expect(screen.queryByRole("link", { name: /^Ana Souza$/i })).not.toBeInTheDocument();
    expect(screen.queryByText("A ficha do aluno não abre sem a permissão.")).not.toBeInTheDocument();
  });

  it("Coordenador e Administrador não chamam a rota do Professor", async () => {
    const { unmount } = setup("COORDINATOR");
    await screen.findByRole("heading", { name: /^Olá, Marcos$/i, level: 1 });
    expect(calls).toEqual([]);
    unmount();
    setup("ADMINISTRATOR");
    await screen.findByRole("heading", { name: /^Olá, Marcos$/i, level: 1 });
    expect(calls).toEqual([]);
  });

  it("CA13: carregando enquanto a rota demora", async () => {
    setup("TEACHER", async () => {
      await delay("infinite");
      return HttpResponse.json(view());
    });
    await waitFor(() => expect(screen.getByText(/^Carregando/)).toBeInTheDocument());
    expect(screen.queryByRole("heading", { name: /^Sua Próxima Aula$/i })).not.toBeInTheDocument();
  });

  it("CA13: erro com Tentar de Novo, que refaz a chamada", async () => {
    let fail = true;
    setup("TEACHER", () => (fail ? HttpResponse.json({ code: "INTERNAL", message: "x" }, { status: 500 }) : HttpResponse.json(view())));
    const retry = await screen.findByRole("button", { name: /^Tentar de Novo$/i }, { timeout: 5000 });
    fail = false;
    await userEvent.setup().click(retry);
    await ready();
    expect(calls.length).toBeGreaterThan(1);
  });

  it("CA13: 403 mostra o sem permissão", async () => {
    setup("TEACHER", () => HttpResponse.json({ code: "FORBIDDEN", message: "x" }, { status: 403 }));
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA13: sem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    const { container } = setup();
    await ready();
    expect(await axeViolations(container)).toEqual([]);
  });
});
