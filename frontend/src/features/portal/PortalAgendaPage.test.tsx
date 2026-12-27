import { queryClient } from "@/lib/queryClient";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { check, openFilters } from "@/test/filters";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { PortalScheduleData, ScheduleLesson } from "./usePortalSchedule";

const session: SessionView = {
  account: { id: "a", email: "x@x.com", name: "Ana Silva" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role: "GUARDIAN", unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
};
const jiu = { id: "m1", name: "Jiu-Jitsu" };
const judo = { id: "m2", name: "Judô" };
const centro = { id: "u1", name: "Centro" };
const lesson = (over: Partial<ScheduleLesson>): ScheduleLesson => ({
  id: "l0",
  date: "2026-10-27",
  startsAt: "19:00",
  endsAt: "20:00",
  title: "Jiu-Jitsu Adulto",
  kind: "MAIN",
  status: "SCHEDULED",
  cancelReasonCode: null,
  cancelReason: null,
  changed: false,
  originalDate: null,
  originalStartsAt: null,
  substitute: false,
  past: false,
  noticeId: null,
  modality: jiu,
  unit: centro,
  teacherName: "Prof. Carlos Teste",
  ...over,
});
const schedule = (over: Partial<PortalScheduleData> = {}): PortalScheduleData => ({
  reduced: false,
  students: [{ id: "s1", name: "Ana Souza", self: true }],
  studentId: "s1",
  scope: "ALL",
  weekStart: "2026-10-25",
  weekEnd: "2026-10-31",
  today: "2026-10-27",
  timezone: "America/Sao_Paulo",
  lessons: [
    lesson({ id: "a", date: "2026-10-26", startsAt: "18:00", endsAt: "19:00", title: "Jiu-Jitsu Manhã", past: true, kind: "OTHER" }),
    lesson({ id: "b", changed: true, originalDate: "2026-10-26", originalStartsAt: "18:00", noticeId: "n1" }),
    lesson({ id: "c", date: "2026-10-29", status: "CANCELLED", cancelReasonCode: "HOLIDAY", title: "Judô Adulto", modality: judo }),
    lesson({ id: "d", date: "2026-10-30", status: "CANCELLED", cancelReasonCode: "OTHER", cancelReason: "Reforma <b>do</b> tatame", title: "Judô Noite", modality: judo }),
    lesson({ id: "e", date: "2026-10-31", kind: "ADHOC", title: "Seminário", substitute: true, changed: true, teacherName: "Prof. Marta Teste" }),
  ],
  noClassDays: [{ date: "2026-10-28", reason: "Feriado municipal", unit: centro }],
  events: [],
  ...over,
});
const serve = (data: PortalScheduleData | ((info: { request: Request }) => Response | Promise<Response>)) =>
  server.use(http.get("/api/v1/portal/schedule", typeof data === "function" ? data : () => HttpResponse.json(data)));

const viewport = (wide: boolean) => (window.innerWidth = wide ? 1280 : 360);

function setup(path = "/portal/agenda") {
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session)),
    http.get("/api/v1/portal/term", () => HttpResponse.json([])),
    http.get("/api/v1/portal/students", () => HttpResponse.json([])),
    http.get("/api/v1/portal/shell", () => HttpResponse.json({ organization: { name: "Academia Alfa", logoUrl: null }, reduced: false, unreadAnnouncements: 0 })),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[path]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const day = (name: string) => screen.getByRole("button", { name: name.replace(/\/\d\d$/, "") });

describe("PortalAgendaPage (RF-POR-04)", () => {
  beforeEach(() => viewport(false));
  afterEach(() => (window.innerWidth = 1024));

  it("celular (CA7, CA10): começa em hoje com Alterada, resumo, Ver aviso; os botões trocam o dia sem recarregar; as setas trocam a semana", async () => {
    const asked: string[] = [];
    serve(({ request }) => {
      asked.push(new URL(request.url).search);
      return HttpResponse.json(schedule());
    });
    const user = userEvent.setup();
    setup();
    expect(await screen.findByRole("region", { name: "Ter 27/10" })).toBeInTheDocument();
    expect(screen.getByText("19h–20h")).toBeInTheDocument();
    expect(screen.getByText("Alterada")).toBeInTheDocument();
    expect(screen.getByText("Turma Principal")).toBeInTheDocument();
    expect(screen.getByText("Era em 26/10/2026 às 18:00")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Ver aviso sobre Jiu-Jitsu Adulto$/i })).toHaveAttribute("href", "/portal/avisos?aviso=n1");
    expect(screen.queryByText("Já Aconteceu")).not.toBeInTheDocument();
    expect(screen.queryByText("Só Consulta")).not.toBeInTheDocument();
    expect(screen.queryByText("Centro")).not.toBeInTheDocument(); // uma unidade só

    await user.click(day("Seg 26/10"));
    expect(screen.getByText("Já Aconteceu")).toBeInTheDocument();
    expect(screen.getByText("Outro Horário")).toBeInTheDocument();

    await user.click(day("Qua 28/10"));
    expect(screen.getByText("Sem Aula")).toBeInTheDocument();
    expect(screen.getByText(/Feriado municipal/)).toBeInTheDocument();

    await user.click(day("Qui 29/10"));
    expect(screen.getByText("Cancelada")).toBeInTheDocument();
    expect(screen.getByText("Motivo: Feriado")).toBeInTheDocument();
    expect(screen.getByText("Judô Adulto")).toHaveClass("line-through");
    expect(screen.queryByRole("link", { name: /Ver Aviso/ })).not.toBeInTheDocument();

    await user.click(day("Sex 30/10"));
    expect(screen.getByText("Motivo: Reforma <b>do</b> tatame")).toBeInTheDocument();

    await user.click(day("Sáb 31/10"));
    expect(screen.getByText("Avulsa")).toBeInTheDocument();
    expect(screen.getByText("Professor substituto: Prof. Marta Teste")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/presen[^ç]|frequ[^ê]|progress|espera|R\$/i);
    expect(asked).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "Próxima Semana" }));
    await waitFor(() => expect(asked.at(-1)).toBe("?week=2026-11-01"));
  });

  it("CA17 (#1182): aula sem professor mostra Professor a Definir, sem a linha do substituto", async () => {
    serve(schedule({ lessons: [lesson({ id: "b", changed: true, substitute: true, teacherName: null })] }));
    setup();
    await screen.findByRole("region", { name: "Ter 27/10" });
    expect(screen.getByText("Professor a Definir")).toBeInTheDocument();
    expect(screen.queryByText(/Professor substituto/)).toBeNull();
  });

  it("controles (CA1, CA2, CA8, CA9): escopo, semana, Hoje e aluno refazem a leitura e mantêm os outros parâmetros", async () => {
    viewport(true);
    const asked: string[] = [];
    serve(({ request }) => {
      asked.push(new URL(request.url).search);
      return HttpResponse.json(
        schedule({
          students: [
            { id: "s1", name: "Ana Souza", self: false },
            { id: "s2", name: "Beto Souza", self: false },
          ],
        }),
      );
    });
    const user = userEvent.setup();
    setup();
    expect(await screen.findByText("25 a 31 de outubro de 2026")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /^Todos os Meus Horários$/i })).toBeChecked();
    await user.click(screen.getByRole("button", { name: /^Próxima Semana$/i }));
    await waitFor(() => expect(asked.at(-1)).toBe("?week=2026-11-01"));
    await user.click(screen.getByRole("radio", { name: /^Só Minha Turma$/i }));
    await waitFor(() => expect(asked.at(-1)).toBe("?week=2026-11-01&scope=MAIN"));
    await user.selectOptions(screen.getByLabelText("Aluno"), "s2");
    await waitFor(() => expect(asked.at(-1)).toBe("?studentId=s2&week=2026-11-01&scope=MAIN"));
    await user.click(screen.getByRole("button", { name: "Hoje" }));
    await waitFor(() => expect(asked.at(-1)).toBe("?studentId=s2&scope=MAIN"));
  });

  it("controles (CA9): a modalidade fica em Filtros, é do cliente e mostra só as aulas da escolhida", async () => {
    viewport(true);
    const asked: string[] = [];
    serve(({ request }) => {
      asked.push(new URL(request.url).search);
      return HttpResponse.json(schedule());
    });
    const user = userEvent.setup();
    setup();
    await screen.findByText("Jiu-Jitsu Adulto");
    const dialog = await openFilters(user);
    await check(user, dialog, "Modalidade", "Judô");
    expect(screen.queryByText("Jiu-Jitsu Adulto")).not.toBeInTheDocument();
    expect(screen.getByText("Judô Adulto")).toBeInTheDocument();
    await check(user, dialog, "Modalidade", "Judô");
    expect(screen.getByText("Jiu-Jitsu Adulto")).toBeInTheDocument();
    expect(asked).toHaveLength(1);
  });

  it("computador: 7 colunas de domingo a sábado, com a faixa de dia sem aula, os avisos em cada dia e a unidade quando há mais de uma", async () => {
    viewport(true);
    serve(schedule({ events: [{ id: "e1", kind: "SEMINAR", date: "2026-10-25", startsAt: "10:00", endsAt: "11:00", title: "Raspagens", notes: "Trazer kimono", unit: { id: "u2", name: "Norte" } }] }));
    setup();
    const wed = await screen.findByRole("region", { name: "Qua 28/10" });
    expect(screen.getAllByRole("region", { name: / \d\d\/\d\d$/ })).toHaveLength(7);
    expect(within(wed).getByText("Sem Aula")).toBeInTheDocument();
    expect(within(wed).getByText("Feriado municipal")).toBeInTheDocument();
    const tue = screen.getByRole("region", { name: "Ter 27/10" });
    expect(within(tue).getByText("19h–20h")).toBeInTheDocument();
    expect(within(tue).getByText("Centro")).toBeInTheDocument();
    expect(within(tue).getByRole("link", { name: /^Ver aviso sobre Jiu-Jitsu Adulto$/i })).toBeInTheDocument();
    const sunday = screen.getByRole("region", { name: "Dom 25/10" });
    expect(within(sunday).getByText("Seminário")).toBeInTheDocument();
    expect(within(sunday).getByText("Trazer kimono")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Jiu-Jitsu Adulto/ })?.getAttribute("href")).toMatch(/avisos/); // o cartão não é link
  });

  it("?aluno=, ?semana= e ?escopo= na URL chegam à leitura", async () => {
    const asked: string[] = [];
    serve(({ request }) => {
      asked.push(new URL(request.url).search);
      return HttpResponse.json(schedule());
    });
    setup("/portal/agenda?aluno=s2&semana=2026-11-02&escopo=MAIN");
    await waitFor(() => expect(asked.at(-1)).toBe("?studentId=s2&week=2026-11-01&scope=MAIN"));
  });

  it("estados (CA2): semana sem aulas mostra o quadro com Sem aulas, sem estado vazio de tela", async () => {
    viewport(true);
    serve(schedule({ lessons: [], noClassDays: [] }));
    setup();
    expect(await screen.findAllByText("Sem aulas")).toHaveLength(7);
    expect(screen.queryByText(/Nenhuma Aula/)).toBeNull();
  });

  it("estados: carregando, erro com Tentar de novo e sem permissão", async () => {
    serve(() => new Promise<Response>(() => {}));
    const loading = setup();
    expect((await screen.findAllByRole("status")).length).toBeGreaterThan(0);
    loading.unmount(); queryClient.clear();

    let calls = 0;
    serve(() => (++calls === 1 ? new HttpResponse(null, { status: 500 }) : HttpResponse.json(schedule())));
    const user = userEvent.setup();
    const failed = setup();
    await user.click(await screen.findByRole("button", { name: /^Tentar de Novo$/i }));
    expect(await screen.findByRole("region", { name: "Ter 27/10" })).toBeInTheDocument();
    expect(calls).toBe(2);
    failed.unmount(); queryClient.clear();

    serve(() => new HttpResponse(null, { status: 403 }));
    setup();
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  for (const dark of [false, true]) {
    for (const wide of [false, true]) {
      it(`sem violações de acessibilidade no tema ${dark ? "escuro" : "claro"}, ${wide ? "grade" : "lista"}`, async () => {
        setDevicePrefersDark(dark);
        viewport(wide);
        serve(schedule());
        const { container } = setup();
        await screen.findByRole("region", { name: wide ? "Sáb 31/10" : "Ter 27/10" });
        await waitFor(async () => expect(await axeViolations(container)).toEqual([]));
      });
    }
  }
});
