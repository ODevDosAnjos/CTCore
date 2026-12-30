import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { expectTeacherAtHome, portalShellOk } from "@/test/portalShell";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow, setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});

const keysOn = { agendaEdit: true, studentContacts: true, trialClasses: true, studentRecord: true };
const UNITS: Record<string, { name: string; keys: Record<string, boolean> }> = {
  u1: { name: "Unidade Centro", keys: { ...keysOn, studentRecord: false } },
  u2: { name: "Unidade Norte", keys: { ...keysOn, studentContacts: false } },
};
const unitHandler = http.get("/api/v1/units/:id", ({ params }) => {
  const u = UNITS[params.id as string];
  return u ? HttpResponse.json({ id: params.id, name: u.name, settings: { teacherPermissions: u.keys } }) : new HttpResponse(null, { status: 404 });
});

function setup(role = "COORDINATOR", path = "/configuracoes/academia/permissoes", reach: { id: string }[] = [{ id: "u1" }]) {
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    portalShellOk, // o Professor usa a moldura do portal (issue 789)
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    // Antes de `/units/:id`, que também casaria com "current".
    http.get("/api/v1/units/current", () => (reach[0] ? HttpResponse.json({ id: reach[0].id, name: UNITS[reach[0].id].name, coverUrl: null, paymentAccount: null }) : new HttpResponse(null, { status: 404 }))),
    http.get("/api/v1/users", () => HttpResponse.json([])),
    unitHandler,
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

const ready = () => screen.findByRole("table");
const row = (name: RegExp) => within(screen.getByRole("table")).getByRole("row", { name: new RegExp(name.source, "i") });
const cells = (name: RegExp) => within(row(name)).getAllByRole("cell");

describe("PermissionsTablePage", () => {
  it("CA4: selos com texto e complemento, sem símbolos", async () => {
    setup();
    await ready();
    expect(cells(/^Auxiliares/).map((c) => c.textContent)).toEqual(["Tudo", "Não Acessa", "Não Acessa"]);
    expect(cells(/^Nome, marca e redes da academia/).map((c) => c.textContent)).toEqual(["Tudo", "Só Consulta", "Não Acessa"]);
    expect(cells(/^Funções$/).map((c) => c.textContent)).toEqual(["Tudo", "Só Consulta", "Não Acessa"]);
    expect(cells(/^Agenda: ver/i).map((c) => c.textContent)).toEqual(["Tudo", "Na Sua Academia", "Nas Turmas Dele"]);
    expect(cells(/^Assinatura e faturas/)[1].textContent).toBe("Não Acessasó a faixa de aviso");
    expect(cells(/^Relatórios/)[2].textContent).toBe("Nas Turmas Delesó o próprio resumo");
    expect(screen.queryByText(/●/)).toBeNull();
  });

  it("RN-ACE-32: estorno, cancelamento e faturamento dizem que o Administrador só faz se o Dono liberar", async () => {
    setup();
    await ready();
    for (const name of [/^Estorno/, /^Cancelar cobrança/, /^Faturamento/]) expect(cells(name)[1].textContent).toBe("Na Sua Academiase o Dono liberar");
    expect(cells(/^Renegociação/)[1].textContent).toBe("Na Sua Academia");
  });

  it("CA5: seis grupos por área, na ordem, com 32 linhas", async () => {
    setup();
    await ready();
    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Área ou Ação", "Dono", "Auxiliar", "Professor"]);
    const groups = within(table).getAllByRole("rowgroup").slice(1);
    expect(groups.map((g) => within(g).getAllByRole("row")[0].textContent)).toEqual(["Alunos", "Financeiro", "Operação", "Comunicação", "Pessoas", "Configurações"]);
    expect(groups.reduce((n, g) => n + within(g).getAllByRole("row").length - 1, 0)).toBe(32);
    expect(within(groups[0]).getByRole("rowheader", { name: /^Aulas Experimentais$/i })).toBeInTheDocument();
    for (const name of [/^Estorno$/i, /^Cancelar cobrança$/i, /^Renegociação$/i, /^Faturamento$/i]) expect(within(groups[1]).getByRole("rowheader", { name })).toBeInTheDocument();
    expect(within(groups[2]).getByRole("rowheader", { name: /^Eventos da Agenda$/i })).toBeInTheDocument();
    expect(within(groups[5]).getByRole("rowheader", { name: /^Assinatura e Faturas$/i })).toBeInTheDocument();
  });

  it.each([
    ["u1", "Desligada na Academia", "Ligada na Academia"],
    ["u2", "Ligada na Academia", "Desligada na Academia"],
  ])("CA6: em %s a ficha e os contatos mostram o estado da chave, com link para a aba", async (id, record, contacts) => {
    setup("COORDINATOR", "/configuracoes/academia/permissoes", [{ id }]);
    await ready();
    for (const [name, text] of [
      [/^Alunos: abrir a ficha/i, record],
      [/^Alunos: contatos e emerg/i, contacts],
    ] as const) {
      const link = within(cells(name)[2]).getByRole("link", { name: text });
      expect(link).toHaveAttribute("href", "/configuracoes/academia?aba=regras");
    }
    expect(within(cells(/^Agenda: ver/i)[2]).queryByRole("link")).toBeNull();
  });

  it("CA7: sem legenda, voltar para a aba com as Permissões do Professor", async () => {
    setup();
    await ready();
    expect(screen.queryByText(/● pode/)).toBeNull();
    expect(screen.queryByText("Voltar aos usuários")).toBeNull();
    expect(screen.getByRole("link", { name: /^Voltar à Academia$/i })).toHaveAttribute("href", "/configuracoes/academia?aba=regras");
    expect(screen.queryByText(/Unidade aberta/)).toBeNull();
  });

  // A tabela usa sempre a unidade da academia (#746, D7; issue 1268): os endereços antigos levam a ela.
  it.each(["/configuracoes/usuarios/permissoes", "/configuracoes/unidade/permissoes", "/configuracoes/unidades/u9/permissoes"])("o endereço antigo %s leva à tabela", async (path) => {
    setup("COORDINATOR", path);
    await ready();
    expect(screen.getByRole("link", { name: /^Voltar à Academia$/i })).toHaveAttribute("href", "/configuracoes/academia?aba=regras");
  });

  it("CA8: carregando enquanto lê a unidade", async () => {
    setup();
    server.use(http.get("/api/v1/units/u1", () => delay("infinite")));
    await screen.findByRole("heading", { name: /^Tabela de Permissões$/i, level: 1 });
    expect(await screen.findByRole("status")).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("CA8: erro com Tentar de novo, que lê de novo e mostra a tabela", async () => {
    let fail = true;
    setup();
    server.use(http.get("/api/v1/units/u1", () => (fail ? new HttpResponse(null, { status: 500 }) : undefined)));
    const retry = await screen.findByRole("button", { name: /^Tentar de Novo$/i });
    fail = false;
    await userEvent.click(retry);
    expect(await screen.findByRole("table")).toBeInTheDocument();
  });

  it.each([
    [403, "Você Não Tem Acesso"],
    [404, "Academia Não Encontrada"], // issue 1200 CA6
  ])("CA8: %s da unidade mostra %s", async (status, title) => {
    setup();
    server.use(http.get("/api/v1/units/u1", () => new HttpResponse(null, { status })));
    expect(await screen.findByRole("heading", { name: title })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tentar de Novo" })).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("CA8: o Professor não tem acesso", async () => {
    setup("TEACHER");
    await expectTeacherAtHome();
    expect(screen.queryByRole("heading", { name: /^Tabela de Permissões$/i })).toBeNull();
  });

  it("CA9: a 360 px cada linha vira bloco com os três perfis, sob o cabeçalho da área, sem tabela", async () => {
    setDeviceNarrow(true);
    setup();
    const alunos = await screen.findByRole("heading", { name: /^Alunos$/i, level: 2 });
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Alunos", "Financeiro", "Operação", "Comunicação", "Pessoas", "Configurações"]);
    expect(screen.getAllByRole("definition")).toHaveLength(32 * 3);
    expect(within(alunos.closest("section")!).getByText("Alunos: Abrir a Ficha")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Desligada na academia$/i })).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA10: sem violações no axe no tema %s, na tela larga e a 360 px", async (_n, dark) => {
    setDevicePrefersDark(dark);
    const { container, unmount } = setup();
    await ready();
    expect(await axeViolations(container)).toEqual([]);
    unmount();
    setDeviceNarrow(true, dark);
    const narrow = setup();
    await screen.findByRole("heading", { name: /^Alunos$/i, level: 2 });
    expect(await axeViolations(narrow.container)).toEqual([]);
  });
});
