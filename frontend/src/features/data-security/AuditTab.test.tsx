import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { vi } from "vitest";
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
    expect(tabNames()).toEqual(["Auditoria", "Importar e Exportar", "Acesso do Suporte", "Duas Etapas"]);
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
    expect(panel()).toHaveTextContent("Ana (Dono)");
    expect(panel()).not.toHaveTextContent("Toda a Academia");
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

  it("CA10: o Administrador vê o item no menu e sem a aba Duas etapas, com os registros da unidade e sem os da organização", async () => {
    await login("admin@exemplo.com");
    open("?aba=duas-etapas");
    await screen.findAllByText("Cobrança Cancelada · Aluna Fictícia");
    expect(tabNames()).toEqual(["Auditoria", "Importar e Exportar"]);
    expect(screen.getAllByText("Aulas Geradas").length).toBeGreaterThan(0);
    expect(screen.queryByText("Dados da Academia Alterados")).toBeNull();
    expect(screen.queryByText("Cortesia Concedida")).toBeNull();
    expect(screen.getAllByRole("link", { name: "Dados e Segurança" }).length).toBeGreaterThan(0);
  });

  describe("Exportar CSV (issue 116)", () => {
    const names: string[] = [];
    let blob: Blob | undefined;
    beforeEach(() => {
      names.length = 0;
      URL.createObjectURL = vi.fn((b: Blob | MediaSource) => ((blob = b as Blob), "blob:x"));
      URL.revokeObjectURL = vi.fn();
      vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
        if (this.download) names.push(this.download);
      });
      vi.setSystemTime(new Date("2026-10-21T12:00:00Z"));
    });
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });
    const ask = async (user: ReturnType<typeof userEvent.setup>) => {
      await user.click(await screen.findByRole("button", { name: "Exportar CSV" }));
      return screen.findByRole("dialog", { name: "Exportar a Auditoria em CSV?" });
    };

    it("CA6 e CA8: confirma com o aviso, baixa o filtro atual com os textos da tela e atualiza a lista", async () => {
      const user = userEvent.setup();
      const asked: string[] = [];
      server.use(
        http.get("/api/v1/audit/export", ({ request }) => {
          asked.push(new URL(request.url).search);
          server.use(
            http.get("/api/v1/audit", () =>
              HttpResponse.json({
                items: [{ id: "9", at: "2026-10-21T12:00:00Z", actorType: "ACCOUNT", actorName: "Ana", actorProfile: "COORDINATOR", action: "audit.exported", subject: null, unit: null, area: "SETTINGS" }],
                page: 1,
                size: 25,
                total: 1,
              }),
            ),
          );
          return HttpResponse.json({
            items: [{ id: "1", at: "2026-10-20T13:05:00Z", actorType: "ACCOUNT", actorName: "Ana", actorProfile: "COORDINATOR", action: "student.updated", subject: "Aluno Fictício", unit: null, area: "STUDENTS" }],
          });
        }),
      );
      open("?area=STUDENTS");
      const dialog = await ask(user);
      expect(dialog).toHaveTextContent("leva dados pessoais");

      await user.click(within(dialog).getByRole("button", { name: "Não" }));
      expect(asked).toEqual([]);

      await user.click(within(await ask(user)).getByRole("button", { name: "Sim, Exportar" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(asked).toEqual(["?area=STUDENTS"]);
      expect(names).toEqual(["auditoria-2026-10-21.csv"]);
      expect(await blob!.text()).toContain("Data;Hora;Quem;O que Aconteceu;Área\r\n20/10/2026;10h05;Ana (Dono);Dados Pessoais Alterados · Aluno Fictício;Alunos\r\n");
      expect((await screen.findAllByText("Auditoria Exportada")).length).toBeGreaterThan(0);
    });

    it.each([
      [422, "UNPROCESSABLE", "Escolha um período menor"],
      [500, "INTERNAL_ERROR", "Não foi possível"],
    ])("CA5 e CA6: erro %s aparece na janela, que continua aberta, e nada é baixado", async (status, code, text) => {
      const user = userEvent.setup();
      server.use(http.get("/api/v1/audit/export", () => HttpResponse.json({ code }, { status })));
      open();
      const dialog = await ask(user);
      await user.click(within(dialog).getByRole("button", { name: "Sim, Exportar" }));
      await waitFor(() => expect(dialog).toHaveTextContent(text));
      expect(names).toEqual([]);
      expect(dialog).not.toHaveTextContent("50");
    });

    it.each([
      ["claro", false],
      ["escuro", true],
    ])("CA8: a janela passa no axe a 360 px no tema %s", async (_n, dark) => {
      setDeviceNarrow(true, dark);
      window.innerWidth = 360;
      const user = userEvent.setup();
      open();
      expect(await axeViolations(await ask(user))).toEqual([]);
    });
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
