import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter, useLocation } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { platformOverview } from "@/mocks/platform";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";

// RF-PNL-01: Plataforma › Início, dentro da moldura da plataforma.
const staff: SessionView = {
  account: { id: "a", email: "plataforma@x.example", name: "Vitor Lima" },
  links: [],
  activeLinkId: null,
  twoFactor: { enabled: true, required: true },
  platform: { role: "OWNER" },
};
const coordinator: SessionView = {
  account: { id: "b", email: "c@x.example", name: "Ana Lima" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role: "COORDINATOR", unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: true, required: true },
};

function Where() {
  const l = useLocation();
  return <span data-testid="where">{l.pathname}</span>;
}

function setup(path = "/plataforma", session: SessionView = staff, overview: () => Response | Promise<Response> = () => HttpResponse.json(platformOverview)) {
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session)),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions("COORDINATOR") })),
    http.get("/api/v1/platform/overview", overview),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[path]}>
        <SessionProvider>
          <App />
          <Where />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}
const ready = () => screen.findByRole("heading", { name: "Funil de Vendas · Últimos 30 Dias", level: 2 });
const stat = (label: string) => screen.getByText(label, { selector: "p" }).parentElement as HTMLElement;

beforeEach(() => localStorage.clear());

describe("PlatformHomePage (RF-PNL-01)", () => {
  it("mostra receita, funil, uso, saúde e os quatro tipos de alerta, sem dado de pessoa", async () => {
    setup();
    await ready();
    expect(screen.getByRole("heading", { name: "Plataforma › Início", level: 1 })).toBeInTheDocument();
    expect(within(stat("Receita mensal prevista")).getByText(/R\$\s31\.480,00/)).toBeInTheDocument();
    expect(within(stat("Receita mensal prevista")).getByText(/▲ 6% sobre o mês anterior/)).toBeInTheDocument();
    expect(within(stat("Organizações pagantes")).getByText("142")).toBeInTheDocument();
    expect(within(stat("Organizações pagantes")).getByText("9 cadastros · 3 cancelamentos")).toBeInTheDocument();
    const rows = screen.getAllByRole("row").slice(1).map((r) => r.textContent);
    expect(rows).toEqual(["Aberturas da demonstração1.284100%", "Cliques em “Criar minha academia”21216,5%", "Cadastros614,8%", "Pagos383%"]);
    expect(within(stat("Erros por hora")).getByText("0,4")).toBeInTheDocument();
    expect(within(stat("Falhas de webhook hoje")).getByText("3")).toBeInTheDocument();
    expect(screen.getByText("Cadastro “Arena Fight Club” repete CNPJ, CPF, telefone ou pagador de quem recebeu reembolso em 03/2026")).toBeInTheDocument();
    expect(screen.getByText("Team Rocha: 18 trocas de vaga de Administrador em 2 dias")).toBeInTheDocument();
    expect(screen.getByText("Academia Alfa: divergência da conciliação em aberto")).toBeInTheDocument();
    expect(screen.getByText("Dojo Norte: falha de webhook em aberto")).toBeInTheDocument();
  });

  it("o menu traz Início, Organizações e Avisos e Novidades (Dono) e o avatar não oferece Minha conta", async () => {
    const user = userEvent.setup();
    setup();
    await ready();
    const nav = screen.getAllByRole("navigation", { name: "Menu Principal" })[0];
    expect(within(nav).getAllByRole("link").map((a) => a.textContent)).toEqual(["Início", "Organizações", "Avisos e Novidades", "Cupons", "Preços", "Catálogo", "Modelos", "Sugestões", "Equipe"]);
    await user.click(screen.getAllByRole("button", { name: /Menu da Conta/ })[0]);
    expect(screen.queryByRole("menuitem", { name: "Minha Conta" })).not.toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /Sair da Conta/ })).toBeInTheDocument();
  });

  it("sem alertas mostra o estado vazio e variação sem mês anterior", async () => {
    setup("/plataforma", staff, () => HttpResponse.json({ ...platformOverview, alerts: [], revenue: { ...platformOverview.revenue, variationPercent: null } }));
    await ready();
    expect(screen.getByText("Nenhum alerta")).toBeInTheDocument();
    expect(screen.getByText("Sem mês anterior para comparar")).toBeInTheDocument();
  });

  it("erro com nova tentativa", async () => {
    const user = userEvent.setup();
    let n = 0;
    setup("/plataforma", staff, () => (n++ === 0 ? HttpResponse.json({ code: "INTERNAL", message: "x", changed: false, fields: [], traceId: "t" }, { status: 500 }) : HttpResponse.json(platformOverview)));
    await user.click(await screen.findByRole("button", { name: /Tentar de Novo/ }));
    await ready();
  });

  it("403 do servidor mostra o estado sem permissão", async () => {
    setup("/plataforma", staff, () => HttpResponse.json({ code: "FORBIDDEN", message: "x", changed: false, fields: [], traceId: "t" }, { status: 403 }));
    expect(await screen.findByText(/não tem acesso|sem permissão|Sem Acesso/i)).toBeInTheDocument();
  });

  it("a equipe que abre / ou um endereço da gestão cai no painel", async () => {
    setup("/alunos");
    await ready();
    expect(screen.getByTestId("where")).toHaveTextContent("/plataforma");
  });

  it("CA12: quem tem vínculo abre /plataforma e vê página não encontrada na moldura dele", async () => {
    setup("/plataforma", coordinator);
    expect(await screen.findByRole("heading", { name: "Página Não Encontrada", level: 1 })).toBeInTheDocument();
    expect(screen.queryByText("Plataforma › Início")).not.toBeInTheDocument();
  });

  it.each([false, true])("axe sem violações (escuro: %s)", async (dark) => {
    setDevicePrefersDark(dark);
    const { container } = setup();
    await ready();
    expect(await axeViolations(container)).toEqual([]);
  });
});
