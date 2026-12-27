import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { check, openFilters } from "@/test/filters";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { portalShellOk } from "@/test/portalShell";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { addDays, brShort, rangeLabel, sundayOf, todayIso, weekDays } from "./agendaDates";
import type { AgendaData, AgendaLesson } from "./useAgenda";

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});

const sunday = () => sundayOf(todayIso());
const lesson = (over: Partial<AgendaLesson>): AgendaLesson => ({
  id: "l1",
  date: sunday(),
  startsAt: "19:00",
  endsAt: "20:00",
  status: "SCHEDULED",
  cancelReason: null,
  cancelReasonCode: null,
  class: { id: "c1", name: "Jiu-Jitsu Adulto" },
  title: null,
  unit: { id: "u1", name: "Centro" },
  modality: { id: "m1", name: "Jiu-Jitsu" },
  teacher: { id: "t1", name: "Ana Souza" },
  substitute: false,
  canEdit: true,
  canCancel: true,
  activeStudents: 10,
  trialClasses: 0,
  ...over,
});
const data = (over: Partial<AgendaData> = {}): AgendaData => ({
  units: [{ id: "u1", name: "Centro" }],
  unit: { id: "u1", name: "Centro" },
  teachers: [{ id: "t1", name: "Ana Souza" }],
  modalities: [
    { id: "m1", name: "Jiu-Jitsu" },
    { id: "m2", name: "Judô" },
  ],
  lessons: [
    lesson({}),
    lesson({ id: "l2", date: addDays(sunday(), 1), class: { id: "c2", name: "Judô Infantil" }, modality: { id: "m2", name: "Judô" }, startsAt: "18:00", endsAt: "19:00", status: "CANCELLED", cancelReason: "Chuva forte" }),
    lesson({ id: "l3", date: addDays(sunday(), 2), substitute: true, teacher: { id: "t2", name: "João Pereira" } }),
  ],
  noClassDays: [{ id: "h1", origin: "HOLIDAY", startsOn: addDays(sunday(), 3), endsOn: addDays(sunday(), 3), reason: "Feriado local" }],
  events: [],
  ...over,
});

let calls: URLSearchParams[];

function setup(opts: { role?: string; width?: number; body?: () => Response | Promise<Response>; view?: AgendaData } = {}) {
  calls = [];
  window.innerWidth = opts.width ?? 1280;
  window.history.replaceState(null, "", "/agenda");
  const role = opts.role ?? "COORDINATOR";
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    // Professor usa a moldura do portal (issue 789).
    portalShellOk,
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: true, units: [{ id: "u1", name: "Centro", shortName: "c" }, { id: "u2", name: "Norte", shortName: "n" }] })),
    http.get("/api/v1/agenda", ({ request }) => {
      calls.push(new URL(request.url).searchParams);
      return opts.body ? opts.body() : HttpResponse.json(opts.view ?? data());
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/agenda"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const ready = () => screen.findByRole("heading", { name: "Agenda", level: 1 });

// Quarta-feira, meio-dia em São Paulo: o teste não depende do dia da semana nem da hora de quem roda.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-11T15:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("AgendaPage", () => {
  it("CA1, CA3, CA9, CA11 (issue 908): quadro com turma, professor, alunos, selos, cancelada riscada, Sem Aula com o motivo e sem legenda", async () => {
    setup();
    await ready();
    const cell = (await screen.findAllByText("Jiu-Jitsu Adulto"))[0].closest("li")!;
    expect(within(cell).getByText("Ana Souza")).toBeInTheDocument();
    expect(within(cell).getByText("19h–20h")).toBeInTheDocument();
    expect(within(cell).getByText("10 alunos")).toBeInTheDocument();
    expect(within(cell).queryByText("Centro")).toBeNull(); // uma unidade só
    const cancelled = screen.getByText("Judô Infantil").closest("li")!;
    expect(screen.getByText("Judô Infantil")).toHaveClass("line-through");
    expect(within(cancelled).getByText("Cancelada")).toBeInTheDocument();
    expect(screen.getByText("Substituição")).toBeInTheDocument();
    const off = screen.getByText("Sem Aula").closest("[data-no-class]")!;
    expect(within(off as HTMLElement).getByText("Feriado local")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: `Dom ${brShort(sunday())}` })).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Modalidades" })).toBeNull();
    expect(calls[0].get("from")).toBe(sunday());
    expect(calls[0].get("to")).toBe(addDays(sunday(), 6));
  });

  it.each([1280, 360])("CA17 (#1182): o cartão da aula sem professor mostra Professor a Definir (%i px)", async (width) => {
    setup({ width, view: data({ lessons: Array.from({ length: 7 }, (_, i) => lesson({ id: `p${i}`, date: addDays(sunday(), i), teacher: null })) }) });
    await ready();
    expect((await screen.findAllByText("Professor a Definir")).length).toBeGreaterThan(0);
  });

  it("CA5, CA6: com mais de uma unidade em Todas o cartão mostra a unidade; o link leva à gaveta mantendo ?semana=", async () => {
    const user = userEvent.setup();
    setup({ view: data({ units: [{ id: "u1", name: "Centro" }, { id: "u2", name: "Norte" }], lessons: [lesson({}), lesson({ id: "l1b", date: addDays(sunday(), 7) })] }) });
    await ready();
    const cell = (await screen.findAllByText("Jiu-Jitsu Adulto"))[0].closest("li")!;
    expect(within(cell).getByText("Centro")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Próxima Semana" }));
    await waitFor(() => expect(calls.at(-1)!.get("from")).toBe(addDays(sunday(), 7)));
    const link = (await screen.findAllByRole("link", { name: /Jiu-Jitsu Adulto/ }))[0];
    expect(link.getAttribute("href")).toBe(`/agenda/aulas/l1b?semana=${addDays(todayIso(), 7)}`);
  });

  it("CA6: aula avulsa e experimentais ganham selo; sem experimental, nenhum", async () => {
    setup({ view: data({ lessons: [lesson({ id: "av", class: null, title: "Seminário", trialClasses: 1 }), lesson({ id: "x", startsAt: "10:00", endsAt: "11:00" })], noClassDays: [] }) });
    await ready();
    expect(await screen.findByText("Avulsa")).toBeInTheDocument();
    expect(screen.getByText("1 experimental")).toBeInTheDocument();
    expect(screen.queryAllByText(/experimental/)).toHaveLength(1);
  });

  it("CA1, CA2 (issue 909): cabeçalho com Novo evento no lugar de Nova aula avulsa e de Feriados e Recessos, sem parágrafo de introdução", async () => {
    setup();
    await ready();
    expect(await screen.findByRole("button", { name: "Novo evento" })).toBeInTheDocument();
    expect(screen.queryByText(/8 semanas sempre criadas/)).toBeNull();
    expect(screen.queryByRole("link", { name: "Feriados e Recessos" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Nova aula avulsa" })).toBeNull();
    expect(screen.queryByText(/As aulas da semana da sua unidade/)).toBeNull();
  });

  it("issue 655 CA5: o cabeçalho tem só o título e as ações, sem subtítulo", async () => {
    setup();
    await ready();
    await screen.findByText("Substituição");
    const header = screen.getByRole("heading", { level: 1 }).closest("header")!;
    expect(header.querySelector("p")).toBeNull();
  });

  it("issue 655 CA1: numa quarta, o quadro vai de domingo a sábado e as semanas andam de domingo em domingo", async () => {
    vi.setSystemTime(new Date("2026-11-25T15:00:00Z"));
    const user = userEvent.setup();
    setup();
    await ready();
    await waitFor(() => expect(calls.at(-1)!.get("from")).toBe("2026-11-22"));
    expect(calls.at(-1)!.get("to")).toBe("2026-11-28");
    await screen.findByText("Substituição");
    const columns = screen.getAllByRole("region", { name: /^(Dom|Seg|Ter|Qua|Qui|Sex|Sáb) / });
    expect(columns[0]).toHaveAccessibleName("Dom 22/11");
    expect(columns[6]).toHaveAccessibleName("Sáb 28/11");
    await user.click(screen.getByRole("button", { name: "Próxima Semana" }));
    await waitFor(() => expect(calls.at(-1)!.get("from")).toBe("2026-11-29"));
    await user.click(screen.getByRole("button", { name: "Semana Anterior" }));
    await user.click(screen.getByRole("button", { name: "Semana Anterior" }));
    await waitFor(() => expect(calls.at(-1)!.get("from")).toBe("2026-11-15"));
  });

  it("issue 655 CA2: num domingo, a semana mostrada começa nesse domingo", async () => {
    vi.setSystemTime(new Date("2026-11-22T15:00:00Z"));
    setup({ view: data({ lessons: [], noClassDays: [] }) });
    await ready();
    await waitFor(() => expect(calls.at(-1)!.get("from")).toBe("2026-11-22"));
    expect(calls.at(-1)!.get("to")).toBe("2026-11-28");
  });

  it("CA2 (issue 909): o Professor também vê Novo evento, só com a opção Aula", async () => {
    const user = userEvent.setup();
    setup({ role: "TEACHER" });
    await ready();
    await screen.findByText("Substituição");
    await user.click(screen.getByRole("button", { name: "Novo evento" }));
    const dialog = await screen.findByRole("dialog", { name: "Novo Evento" });
    expect(within(dialog).queryByRole("radio", { name: "Recesso" })).toBeNull();
    expect(within(dialog).queryByRole("radio", { name: "Seminário" })).toBeNull();
  });

  it("CA8 (issue 908): só Hoje e as setas; a faixa do período acompanha", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Substituição");
    expect(screen.queryByRole("radio", { name: /Semana/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Próxima Semana" }));
    await waitFor(() => expect(calls.at(-1)!.get("from")).toBe(addDays(sunday(), 7)));
    await user.click(screen.getByRole("button", { name: "Hoje" }));
    await waitFor(() => expect(calls.at(-1)!.get("from")).toBe(sunday()));
    await user.click(screen.getByRole("button", { name: "Semana Anterior" }));
    await waitFor(() => expect(calls.at(-1)!.get("from")).toBe(addDays(sunday(), -7)));
    expect(screen.getByText("1 a 7 de novembro de 2026")).toBeInTheDocument();
  });

  it("CA4: escolher professor e modalidades (várias) refaz a consulta e o botão conta os filtros", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Substituição");
    const dialog = await openFilters(user);
    await check(user, dialog, "Professor", "Ana Souza");
    await waitFor(() => expect(calls.at(-1)!.get("teacherId")).toBe("t1"));
    await check(user, dialog, "Modalidade", "Judô");
    await check(user, dialog, "Modalidade", "Jiu-Jitsu");
    await waitFor(() => expect(calls.at(-1)!.get("modalityId")).toBe("m2,m1"));
    expect(screen.getByRole("button", { name: "Filtros 2" })).toBeInTheDocument();
  });

  it("CA13: com mais de uma unidade aparece o seletor e escolher refaz a consulta sem os filtros antigos", async () => {
    const user = userEvent.setup();
    setup({ view: data({ units: [{ id: "u1", name: "Centro" }, { id: "u2", name: "Norte" }] }) });
    await user.selectOptions(await screen.findByLabelText("Unidade"), "u2");
    await waitFor(() => expect(calls.at(-1)!.get("unitId")).toBe("u2"));
    expect(calls.at(-1)!.get("teacherId")).toBeNull();
  });

  it("issue 655 CA7: trocar a unidade no topo limpa os filtros de professor e modalidade", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Substituição");
    const dialog = await openFilters(user);
    await check(user, dialog, "Professor", "Ana Souza");
    await check(user, dialog, "Modalidade", "Jiu-Jitsu");
    await waitFor(() => expect(calls.at(-1)!.get("modalityId")).toBe("m1"));
    await user.keyboard("{Escape}");
    await user.click(screen.getAllByRole("button", { name: /Unidade ativa/i })[0]);
    await user.click(screen.getByRole("button", { name: "Norte" }));
    await waitFor(() => expect(calls.at(-1)!.get("unitId")).toBe("u2"));
    expect(calls.at(-1)!.get("modalityId")).toBeNull();
    expect(calls.at(-1)!.get("teacherId")).toBeNull();
  });

  it("RNF-58 CA5: com unidade escolhida no topo a consulta leva a dela e o seletor de unidade some", async () => {
    localStorage.setItem("ctcore.unitScope.l1", "u2");
    setup({ view: data({ units: [{ id: "u1", name: "Centro" }, { id: "u2", name: "Norte" }] }) });
    await ready();
    await waitFor(() => expect(calls.at(-1)!.get("unitId")).toBe("u2"));
    expect(screen.queryByLabelText("Unidade")).toBeNull();
  });

  it("CA7: a 360 px mostra o dia de hoje, os botões trocam o dia, as setas andam a semana mantendo o dia e Hoje volta", async () => {
    const user = userEvent.setup();
    setup({ width: 360 });
    await ready();
    const today = todayIso();
    const region = (iso: string) => screen.findByRole("region", { name: new RegExp(brShort(iso)) });
    expect(await region(today)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: `Qui ${Number(addDays(today, 1).slice(8))}` }));
    expect(await region(addDays(today, 1))).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Próxima Semana" }));
    expect(await region(addDays(today, 8))).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Hoje" }));
    expect(await region(today)).toBeInTheDocument();
  });

  it("CA10: no celular o Professor tem Hoje e as setas, sem Filtros", async () => {
    setup({ role: "TEACHER", width: 390 });
    await ready();
    expect(await screen.findByRole("button", { name: "Hoje" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Filtros/ })).toBeNull();
  });

  it("CA15: carregando, vazio, erro com Tentar de novo e sem permissão", async () => {
    const user = userEvent.setup();
    let fail = true;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r)); // segura a resposta até o "Carregando…" ser visto
    const view = async () => {
      await gate;
      return fail ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : HttpResponse.json(data({ lessons: [], noClassDays: [] }));
    };
    setup({ body: view });
    // O primeiro "Carregando…" é o da sessão: esperar o pedido e olhar só o da tela, no <main>.
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(within(screen.getByRole("main")).getByText("Carregando…")).toBeInTheDocument();
    release();
    const retry = await screen.findByRole("button", { name: "Tentar de Novo" });
    fail = false;
    await user.click(retry);
    expect(await screen.findAllByText("Sem aulas")).toHaveLength(7);
    expect(screen.queryByText(/Nenhuma Aula/)).toBeNull();
  });

  it("CA15: sem permissão quando o servidor responde 403", async () => {
    setup({ body: () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }) });
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it.each(["COORDINATOR", "ADMINISTRATOR", "TEACHER"])("%s vê Agenda em Operação e chega à tela", async (role) => {
    setup({ role });
    await ready();
    expect(screen.getAllByRole("link", { name: "Agenda" })[0]).toHaveAttribute("href", "/agenda");
  });

  it("CA12: o arquivo de tradução da tela não menciona lista de espera, presença nem frequência", () => {
    const text = JSON.stringify(JSON.parse(readFileSync(join(process.cwd(), "src/i18n/pt-BR.json"), "utf8")).agenda);
    expect(text).not.toMatch(/presen|frequ|espera/i);
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA15: a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    const { container } = setup({ width: 360 });
    await ready();
    await waitFor(() => expect(screen.queryByText("Carregando…")).toBeNull());
    expect(await axeViolations(container)).toEqual([]);
  });

  it("CA15: a grade a 1280 px não tem violações no axe", async () => {
    const { container } = setup();
    await screen.findByText("Substituição");
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("agendaDates", () => {
  it("issue 655 CA1, CA2: a semana começa no domingo; o domingo é o começo da própria semana", () => {
    expect(sundayOf("2026-11-25")).toBe("2026-11-22");
    expect(sundayOf("2026-11-22")).toBe("2026-11-22");
    expect(sundayOf("2026-11-28")).toBe("2026-11-22");
    expect(weekDays("2026-11-25")).toEqual(["2026-11-22", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28"]);
  });

  it("D2: faixa por extenso, com mês e ano quando a semana cruza meses", () => {
    expect(rangeLabel("2026-10-12", "2026-10-18")).toBe("12 a 18 de outubro de 2026");
    expect(rangeLabel("2026-09-28", "2026-10-04")).toBe("28 de setembro a 4 de outubro de 2026");
    expect(rangeLabel("2026-12-28", "2027-01-03")).toBe("28 de dezembro de 2026 a 3 de janeiro de 2027");
  });
});
