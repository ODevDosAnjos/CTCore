import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter, useLocation } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { platformOrganizationList } from "@/mocks/platform";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";

// RF-PNL-02: Plataforma › Organizações, dentro da moldura da plataforma.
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
const failure = (status: number, code: string) => HttpResponse.json({ code, message: "x", changed: false, fields: [], traceId: "t" }, { status });

function Where() {
  const l = useLocation();
  return <span data-testid="where">{l.pathname + l.search}</span>;
}

function setup(path = "/plataforma/organizacoes", session: SessionView = staff, list?: (request: Request) => Response | Promise<Response>) {
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session)),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions("COORDINATOR") })),
    http.get("/api/v1/platform/organizations", ({ request }) => {
      if (list) return list(request);
      const { status, body } = platformOrganizationList(new URL(request.url).searchParams);
      return HttpResponse.json(body, { status });
    }),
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
const ready = () => screen.findByRole("heading", { name: "Plataforma › Organizações", level: 1 });
const rowOf = (name: string) => screen.getAllByRole("row").find((r) => within(r).queryByText(name)) as HTMLElement;

beforeEach(() => localStorage.clear());

describe("PlatformOrganizationsPage (RF-PNL-02)", () => {
  it("mostra a tabela na moldura da plataforma com Organizações ativo no menu, as colunas da especificação e o selo com os motivos", async () => {
    setup();
    await ready();
    await screen.findByText("Team Rocha");
    const nav = screen.getAllByRole("navigation", { name: "Menu Principal" })[0];
    expect(within(nav).getByRole("link", { name: "Organizações" })).toHaveAttribute("aria-current", "page");
    const head = screen.getAllByRole("columnheader").map((c) => c.textContent);
    expect(head).toEqual(expect.arrayContaining(["Organização", "Coordenador", "Cidade", "Unidades", "Vagas de Administrador", "Desconto", "Fatura", "Assinatura", "Mercado Pago", "Último Acesso", "Entrada"]));

    const rocha = within(rowOf("Team Rocha"));
    expect(rocha.getByText("Marcos Rocha")).toBeInTheDocument();
    expect(rocha.getByText("4 hoje · pico 6")).toBeInTheDocument();
    expect(rocha.getByText("20%")).toBeInTheDocument();
    expect(rocha.getByText(/R\$\s280,00/)).toBeInTheDocument();
    expect(rocha.getByText("Ativa")).toBeInTheDocument();
    const fight = within(rowOf("Fight Club Norte"));
    expect(fight.getByText("Em risco")).toBeInTheDocument();
    expect(fight.getByText("Gestão sem acesso há 14 dias · Alunos ativos caíram 20% em 2 ciclos")).toBeInTheDocument();
    const nova = within(rowOf("Nova Academia"));
    expect(nova.getAllByText("—").length).toBeGreaterThan(3);
    expect(nova.getByText("Sem registro")).toBeInTheDocument();
    expect(within(rowOf("Dojo Aurora")).getByText("desde 01/12/2026")).toBeInTheDocument();
  });

  it("os filtros rápidos têm contagem e trocar filtro, busca e ordem muda o endereço", async () => {
    const user = userEvent.setup();
    setup();
    await ready();
    await screen.findByText("Team Rocha");
    await user.click(screen.getByRole("button", { name: /^Filtros/ }));
    expect(screen.getByRole("radio", { name: /Em atraso.*2/ })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Cortesia.*1/ })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Sem acesso há 14 dias.*1/ })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Configuração incompleta.*2/ })).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: /Em risco.*4/ }));
    expect(screen.getByTestId("where")).toHaveTextContent("filter=AT_RISK");
    await user.click(screen.getByRole("button", { name: /Concluir/ }));
    await screen.findByText("Dojo Aurora");
    expect(screen.queryByText("Team Rocha")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Ordenar por Entrada/ }));
    expect(screen.getByTestId("where")).toHaveTextContent("ordem=joinedAt");
  });

  it("a busca vai para o endereço e filtra sem caixa nem acento", async () => {
    const user = userEvent.setup();
    setup();
    await ready();
    await screen.findByText("Team Rocha");
    await user.type(screen.getAllByRole("searchbox")[0], "ACAO");
    await screen.findByText("Ação Marcial Sul");
    expect(screen.queryByText("Team Rocha")).not.toBeInTheDocument();
    expect(screen.getByTestId("where")).toHaveTextContent("q=ACAO");
  });

  it("lista vazia mostra Nenhuma Organização", async () => {
    setup("/plataforma/organizacoes", staff, () => HttpResponse.json({ items: [], page: 1, size: 25, total: 0, counts: { all: 0, overdue: 0, courtesy: 0, noAccess: 0, incomplete: 0, atRisk: 0 } }));
    expect(await screen.findByText("Nenhuma Organização")).toBeInTheDocument();
  });

  it("erro com nova tentativa só na área central", async () => {
    const user = userEvent.setup();
    let n = 0;
    setup("/plataforma/organizacoes", staff, (request) => {
      if (n++ === 0) return failure(500, "INTERNAL");
      const { body } = platformOrganizationList(new URL(request.url).searchParams);
      return HttpResponse.json(body);
    });
    await user.click(await screen.findByRole("button", { name: /Tentar de Novo/ }));
    expect(await screen.findByText("Team Rocha")).toBeInTheDocument();
    expect(screen.getAllByRole("navigation", { name: "Menu Principal" })[0]).toBeInTheDocument();
  });

  it("403 do servidor mostra o estado sem permissão", async () => {
    setup("/plataforma/organizacoes", staff, () => failure(403, "FORBIDDEN"));
    expect(await screen.findByText(/não tem acesso|sem permissão|Sem Acesso/i)).toBeInTheDocument();
  });

  it("CA11: quem tem vínculo abre /plataforma/organizacoes e vê página não encontrada na moldura dele", async () => {
    setup("/plataforma/organizacoes", coordinator);
    expect(await screen.findByRole("heading", { name: "Página Não Encontrada", level: 1 })).toBeInTheDocument();
    expect(screen.queryByText("Plataforma › Organizações")).not.toBeInTheDocument();
  });

  it.each([false, true])("axe sem violações (escuro: %s)", async (dark) => {
    setDevicePrefersDark(dark);
    const { container } = setup();
    await ready();
    await screen.findByText("Team Rocha");
    expect(await axeViolations(container)).toEqual([]);
  });
});
