import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow, setDevicePrefersDark } from "@/test/device";
import { expectTeacherAtHome, portalShellOk } from "@/test/portalShell";
import { ThemeProvider } from "@/theme/ThemeProvider";

const URL_BASE = "/configuracoes/dados-e-seguranca";
const login = (email: string) =>
  fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "x" }) });

const open = (query = "") => {
  queryClient.clear();
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[URL_BASE + query]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
};
const tabNames = () => within(screen.getByRole("tablist", { name: "Seções de Dados e segurança" })).getAllByRole("tab").map((x) => x.textContent);
const panel = () => screen.getByRole("tabpanel");

describe("Dados e segurança › Auditoria (issue 114)", () => {
  afterEach(() => setDevicePrefersDark(false));
  beforeEach(() => login("ana@exemplo.com"));

  it("CA10: o Coordenador vê Auditoria (padrão) e Duas etapas", async () => {
    open();
    expect((await screen.findAllByText("Dados Pessoais Alterados · Aluno Fictício")).length).toBeGreaterThan(0);
    expect(tabNames()).toEqual(["Auditoria", "Duas Etapas"]);
    // R1 das regras de tela: data e hora em colunas separadas.
    const headers = within(panel()).getAllByRole("columnheader").map((x) => x.textContent);
    expect(headers.slice(0, 2)).toEqual(["Data", "Hora"]);
    expect(screen.getByRole("tab", { name: "Auditoria" })).toHaveAttribute("aria-selected", "true");
  });

  it("CA2 (R5): atores sem pessoa aparecem pelo tipo, sem código de ação nem de perfil", async () => {
    open();
    await screen.findAllByText("Aulas Geradas");
    expect(panel()).toHaveTextContent("Sistema");
    expect(panel()).toHaveTextContent("Suporte da Plataforma");
    expect(panel()).toHaveTextContent("Ana (Coordenador)");
    expect(panel()).toHaveTextContent("Toda a Organização");
    expect(panel().textContent).not.toMatch(/student\.|COORDINATOR|PLATFORM_|SYSTEM/);
  });

  it("CA8: ação desconhecida mostra Outra Alteração", async () => {
    server.use(
      http.get("/api/v1/audit", () =>
        HttpResponse.json({
          items: [{ id: "1", at: "2026-10-20T13:05:00Z", actorType: "SITE", actorName: null, actorProfile: null, action: "algo.novo", subject: null, unit: null, area: "SETTINGS" }],
          page: 1,
          size: 25,
          total: 1,
        }),
      ),
    );
    open();
    expect((await screen.findAllByText("Outra Alteração")).length).toBeGreaterThan(0);
  });

  it("CA9: filtros vêm do endereço, e o vazio com filtro oferece limpar", async () => {
    open("?aba=auditoria&area=AGENDA");
    await screen.findAllByText("Aulas Geradas");
    expect(screen.queryByText(/Dados Pessoais Alterados/)).toBeNull();
    open("?area=ACCESS");
    expect(await screen.findByText("Nenhum Registro com Estes Filtros")).toBeInTheDocument();
  });

  it("CA9: erro com Tentar de Novo, vazio e sem permissão", async () => {
    const user = userEvent.setup();
    server.use(http.get("/api/v1/audit", () => HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }), { once: true }));
    const first = open();
    await user.click(await screen.findByRole("button", { name: "Tentar de Novo" }));
    await screen.findAllByText("Aulas Geradas");
    first.unmount();

    server.use(http.get("/api/v1/audit", () => HttpResponse.json({ items: [], page: 1, size: 25, total: 0 }), { once: true }));
    const empty = open();
    expect(await screen.findByText("Nenhum Registro Ainda")).toBeInTheDocument();
    empty.unmount();

    server.use(http.get("/api/v1/audit", () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 })));
    open();
    await screen.findByRole("tablist", { name: "Seções de Dados e segurança" });
    await waitFor(() => expect(panel()).toHaveTextContent("Você Não Tem Acesso"));
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA9: a 360 px usa cartões e passa no axe no tema %s", async (_n, dark) => {
    setDeviceNarrow(true, dark);
    window.innerWidth = 360;
    const { container } = open();
    await screen.findByText("Aulas Geradas");
    expect(screen.queryByRole("table")).toBeNull();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("CA10: o Administrador vê o item no menu e só a aba Auditoria, com os registros da unidade", async () => {
    await login("admin@exemplo.com");
    open("?aba=duas-etapas");
    await screen.findAllByText("Cobrança Cancelada · Aluna Fictícia");
    expect(tabNames()).toEqual(["Auditoria"]);
    expect(screen.queryByText("Aulas Geradas")).toBeNull();
    expect(screen.getAllByRole("link", { name: "Dados e Segurança" }).length).toBeGreaterThan(0);
  });

  // O Professor usa a moldura do portal (issue 789): o endereço da gestão leva ao Início, como nas outras configurações.
  it("CA10: o Professor que digita o endereço não vê a auditoria", async () => {
    server.use(portalShellOk);
    await login("prof@exemplo.com");
    open();
    await expectTeacherAtHome();
    expect(screen.queryByText("Aulas Geradas")).toBeNull();
  });
});
