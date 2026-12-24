import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { MemoryRouter, useLocation } from "react-router";
import { App } from "@/App";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { queryClient } from "@/lib/queryClient";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";

const level = (id: string, name: string, position: number, maxDegree: number, color: string) => ({ id, name, color, secondaryColor: null, position, maxDegree });
const levels = [level("lw", "Branca", 0, 4, "#FFFFFF"), level("lb", "Azul", 1, 4, "#0000CD"), level("lp", "Roxa", 2, 2, "#800080")];
const student = (id: string, name: string, levelId: string, degree: number, achievedOn = "2026-06-01") => ({ id, name, current: { levelId, degree, achievedOn } });
const context = (over: Record<string, unknown> = {}) => ({
  class: { id: "c1", name: "Adulto Noite", unitId: "u1" },
  modality: { id: "m1", name: "Jiu-Jitsu" },
  today: "2026-12-10",
  notifyDefault: true,
  levels,
  teachers: [{ id: "t1", name: "Ana Souza" }],
  students: [student("s1", "Bruno Lima", "lw", 1), student("s2", "Carla Dias", "lb", 4, "2026-08-20"), student("s3", "Davi Rocha", "lp", 2)],
  ...over,
});
const options = { modalities: [{ id: "m1", name: "Jiu-Jitsu", levels: [{ id: "lw", name: "Branca" }] }], classes: [{ id: "c1", name: "Adulto Noite", modalityId: "m1" }] };

let sent: Record<string, unknown>[];
function Address() {
  const l = useLocation();
  return <output data-testid="address">{l.pathname + l.search}</output>;
}

function setup({ path = "/graduacao/lote?turma=c1" as string | { pathname: string; search: string; state: unknown }, role = "COORDINATOR", ctx = () => HttpResponse.json(context()) as Response | Promise<Response>, post = () => HttpResponse.json({ ids: ["a", "b"] }, { status: 201 }) as Response | Promise<Response> } = {}) {
  queryClient.clear();
  sent = [];
  server.use(
    http.get("/api/v1/auth/session", () =>
      HttpResponse.json({
        account: { id: "a1", email: "ana@exemplo.com", name: "Ana" },
        twoFactor: { enabled: true, required: false },
        links: [{ id: "l1", organizationId: "o1", organizationName: "Academia Alfa", role, unitIds: [], unitNames: ["Centro"], startsOn: "2026-01-10", studentNames: [], lastAccessAt: null }],
        activeLinkId: "l1",
      }),
    ),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: true, units: [{ id: "u1", name: "Unidade Centro", shortName: "Centro" }] })),
    http.get("/api/v1/graduations/options", () => HttpResponse.json(options)),
    http.get("/api/v1/graduations", () => HttpResponse.json({ items: [], page: 1, size: 25, total: 0, summary: { graduations: 0, degrees: 0, beltChanges: 0 } })),
    http.get("/api/v1/graduations/batch-context", () => ctx()),
    http.post("/api/v1/graduations/batch", async ({ request }) => {
      sent.push((await request.json()) as Record<string, unknown>);
      return post();
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[path]}>
        <Address />
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const choice = (name: string) => screen.getByRole("combobox", { name: `Graduação de ${name}` });
const submit = (n: number) => screen.getByRole("button", { name: n === 0 ? "Registrar Graduações" : n === 1 ? "Registrar 1 Graduação" : `Registrar ${n} Graduações` });
const open = async () => {
  await screen.findByRole("heading", { name: "Graduar Vários Alunos", level: 1 });
  await screen.findByText("Bruno Lima");
};

describe("GraduationBatchPage (RF-GRA-03)", () => {
  it("CA10: contador e botão acompanham as marcações; sem marcação o botão fica desabilitado", async () => {
    const user = userEvent.setup();
    setup();
    await open();
    expect(screen.getByText("0 de 3 marcados")).toBeInTheDocument();
    expect(submit(0)).toBeDisabled();
    await user.selectOptions(choice("Bruno Lima"), "Mais um Grau");
    await user.selectOptions(choice("Carla Dias"), "Próximo Nível");
    expect(screen.getByText("2 de 3 marcados")).toBeInTheDocument();
    expect(submit(2)).toBeDisabled();
    await user.selectOptions(screen.getByLabelText(/Professor que Graduou/), "Ana Souza");
    expect(submit(2)).toBeEnabled();
    await user.selectOptions(choice("Carla Dias"), "Não Graduar");
    expect(screen.getByText("1 de 3 marcados")).toBeInTheDocument();
    expect(submit(1)).toBeEnabled();
  });

  it("CA3: grau máximo e último nível ficam desabilitados com a razão", async () => {
    setup();
    await open();
    const carla = within(choice("Carla Dias"));
    expect(carla.getByRole("option", { name: "Mais um Grau (já está no grau máximo)" })).toBeDisabled();
    expect(carla.getByRole("option", { name: "Próximo Nível" })).toBeEnabled();
    expect(within(choice("Davi Rocha")).getByRole("option", { name: "Próximo Nível (já está no último nível)" })).toBeDisabled();
    expect(within(choice("Bruno Lima")).getByRole("option", { name: "Mais um Grau" })).toBeEnabled();
  });

  it("CA10: o filtro de nível mostra só aquele nível e mantém as marcações dos que saíram da vista", async () => {
    const user = userEvent.setup();
    setup();
    await open();
    await user.selectOptions(choice("Bruno Lima"), "Mais um Grau");
    await user.selectOptions(screen.getByLabelText("Nível Atual"), "Azul");
    expect(screen.queryByText("Bruno Lima")).toBeNull();
    expect(screen.getByText("Carla Dias")).toBeInTheDocument();
    expect(screen.getByText("1 de 3 marcados")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Nível Atual"), "Todos os Níveis");
    expect(choice("Bruno Lima")).toHaveValue("NEXT_DEGREE");
  });

  it("CA4, CA5: data futura ou antes da graduação de um marcado, e professor, bloqueiam o envio", async () => {
    const user = userEvent.setup();
    setup();
    await open();
    await user.selectOptions(choice("Carla Dias"), "Próximo Nível");
    const date = screen.getByLabelText(/Data da Graduação/);
    expect(date).toHaveValue("2026-12-10");
    await user.clear(date);
    await user.type(date, "2026-12-11");
    expect(await screen.findByText("A data não pode ser futura.")).toBeInTheDocument();
    await user.clear(date);
    await user.type(date, "2026-08-01");
    expect(await screen.findByText(/anterior à da graduação atual/)).toBeInTheDocument();
    await user.clear(date);
    await user.type(date, "2026-08-20");
    await waitFor(() => expect(screen.queryByText(/anterior à da graduação atual/)).toBeNull());
    expect(submit(1)).toBeDisabled(); // falta o professor
    await user.selectOptions(screen.getByLabelText(/Professor que Graduou/), "Ana Souza");
    expect(submit(1)).toBeEnabled();
  });

  it("CA5: sem professor na modalidade, avisa e não envia", async () => {
    const user = userEvent.setup();
    setup({ ctx: () => HttpResponse.json(context({ teachers: [] })) });
    await open();
    await user.selectOptions(choice("Bruno Lima"), "Mais um Grau");
    expect(screen.getByText(/Cadastre um professor ativo/)).toBeInTheDocument();
    expect(submit(1)).toBeDisabled();
  });

  it("registra: envia o corpo do contrato, avisa e volta à lista", async () => {
    const user = userEvent.setup();
    setup();
    await open();
    await user.selectOptions(choice("Bruno Lima"), "Mais um Grau");
    await user.selectOptions(choice("Carla Dias"), "Próximo Nível");
    await user.selectOptions(screen.getByLabelText(/Professor que Graduou/), "Ana Souza");
    await user.click(screen.getByLabelText("Avisar os alunos"));
    await user.click(submit(2));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({
      classId: "c1",
      achievedOn: "2026-12-10",
      teacherId: "t1",
      notify: false,
      items: [
        { studentId: "s1", fromLevelId: "lw", fromDegree: 1, action: "NEXT_DEGREE" },
        { studentId: "s2", fromLevelId: "lb", fromDegree: 4, action: "NEXT_LEVEL" },
      ],
    });
    expect(await screen.findByText("2 graduações registradas.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("address").textContent).toBe("/graduacao"));
  });

  it("CA11: erro do servidor mostra o aluno apontado e não sai da tela", async () => {
    const user = userEvent.setup();
    setup({ post: () => HttpResponse.json({ code: "CONFLICT", fields: [{ field: "items[0]", message: "Bruno Lima: a graduação mudou, recarregue a tela" }] }, { status: 409 }) });
    await open();
    await user.selectOptions(choice("Bruno Lima"), "Mais um Grau");
    await user.selectOptions(screen.getByLabelText(/Professor que Graduou/), "Ana Souza");
    await user.click(submit(1));
    expect(await screen.findByText("Bruno Lima: a graduação mudou, recarregue a tela")).toBeInTheDocument();
    expect(screen.getByTestId("address").textContent).toBe("/graduacao/lote?turma=c1");
  });

  it("CA11: sem turma pede para escolher; escolher a turma coloca-a no endereço", async () => {
    const user = userEvent.setup();
    setup({ path: "/graduacao/lote" });
    expect(await screen.findByText("Escolha a turma para ver os alunos que podem ser graduados.")).toBeInTheDocument();
    await user.selectOptions(await screen.findByRole("combobox", { name: /^Turma/ }), "Adulto Noite");
    await screen.findByText("Bruno Lima");
    expect(screen.getByTestId("address").textContent).toBe("/graduacao/lote?turma=c1");
  });

  it("CA11: estados vazio, carregando, erro com tentar de novo e sem permissão", async () => {
    const user = userEvent.setup();
    let fail = true;
    setup({ ctx: () => (fail ? HttpResponse.json({ code: "INTERNAL" }, { status: 500 }) : HttpResponse.json(context({ students: [] }))) });
    expect(await screen.findByText("Não foi possível carregar")).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Tentar de Novo" }));
    expect(await screen.findByText("Nenhum Aluno para Graduar")).toBeInTheDocument();
  });

  it("CA11: carregando mostra o estado de carga; 403 vira sem permissão", async () => {
    setup({ ctx: async () => (await delay(80), HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 })) });
    expect(await screen.findByText("Carregando…")).toBeInTheDocument();
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("CA11: Professor não abre a tela", async () => {
    setup({ role: "TEACHER" });
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Graduar Vários Alunos", level: 1 })).toBeNull());
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("a 360 px a tela não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const user = userEvent.setup();
    setup();
    await open();
    await user.selectOptions(choice("Bruno Lima"), "Mais um Grau");
    expect(await axeViolations(document.body)).toEqual([]);
  });
});

describe("botão em Graduações", () => {
  it("CA11: aparece para quem tem a permissão e leva à tela", async () => {
    const user = userEvent.setup();
    setup({ path: "/graduacao" });
    await user.click(await screen.findByRole("button", { name: "Graduar Vários Alunos" }));
    expect(screen.getByTestId("address").textContent).toBe("/graduacao/lote");
    await screen.findByText("Escolha a turma para ver os alunos que podem ser graduados.");
  });

  it("issue 799 CA6: vinda da lista de Alunos, mostra só os marcados, cita quem não pode e deixa ver a turma toda", async () => {
    const user = userEvent.setup();
    setup({ path: { pathname: "/graduacao/lote", search: "?turma=c1", state: { classId: "c1", marked: [{ id: "s1", name: "Bruno Lima" }, { id: "s9", name: "Nina Sem Faixa" }] } } });
    await screen.findByRole("combobox", { name: "Graduação de Bruno Lima" });
    expect(screen.queryByRole("combobox", { name: "Graduação de Carla Dias" })).not.toBeInTheDocument();
    expect(screen.getByText(/Nina Sem Faixa/)).toBeInTheDocument();
    expect(choice("Bruno Lima")).toHaveValue("NONE");
    await user.click(screen.getByRole("button", { name: "Mostrar a turma toda" }));
    expect(choice("Carla Dias")).toBeInTheDocument();
  });
});
