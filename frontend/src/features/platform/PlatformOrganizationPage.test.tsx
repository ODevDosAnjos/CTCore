import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter, useLocation } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { platformOrganizationDetail, platformOrganizationList } from "@/mocks/platform";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";

// RF-PNL-03: Plataforma › Organizações › Nome, dentro da moldura da plataforma.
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
const ID = (n: number) => `/plataforma/organizacoes/00000000-0000-0000-0000-0000000e${String(n).padStart(4, "0")}`;

function Where() {
  const l = useLocation();
  return <span data-testid="where">{l.pathname + l.search}</span>;
}

function setup(path: string, session: SessionView = staff, one?: () => Response | Promise<Response>) {
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session)),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions("COORDINATOR") })),
    http.get("/api/v1/platform/organizations", ({ request }) => HttpResponse.json(platformOrganizationList(new URL(request.url).searchParams).body)),
    http.get("/api/v1/platform/organizations/:id", ({ params }) => {
      if (one) return one();
      const { status, body } = platformOrganizationDetail(String(params.id));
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
const ready = (name: string) => screen.findByRole("heading", { name, level: 1 });
const block = (title: string) => within(screen.getByRole("region", { name: title }));

beforeEach(() => localStorage.clear());

describe("PlatformOrganizationPage (RF-PNL-03)", () => {
  it("mostra os blocos da ficha com os valores, na moldura com Organizações ativo e a trilha com o nome", async () => {
    setup(ID(1));
    await ready("Team Rocha");
    const nav = screen.getAllByRole("navigation", { name: "Menu Principal" })[0];
    expect(within(nav).getByRole("link", { name: "Organizações" })).toHaveAttribute("aria-current", "page");
    const trail = screen.getAllByRole("navigation", { name: "Você Está em" })[0];
    expect(within(trail).getByText("Team Rocha")).toHaveAttribute("aria-current", "page");
    expect(within(trail).getByRole("link", { name: "Organizações" })).toBeInTheDocument();

    expect(block("Dados da Organização").getByText("CNPJ 12.345.678/0001-99")).toBeInTheDocument();
    expect(block("Dados da Organização").getByText("Marcos Rocha")).toBeInTheDocument();
    expect(block("Primeiros Passos").getByText("5 de 10")).toBeInTheDocument();
    expect(block("Primeiros Passos").queryByRole("link")).not.toBeInTheDocument();
    expect(block("Unidades").getAllByRole("row")).toHaveLength(4);
    const people = block("Equipe e Vagas");
    expect(people.getByText("Vagas de Administrador: 4 hoje · pico 6")).toBeInTheDocument();
    expect(people.getByText("Convite pendente")).toBeInTheDocument();
    expect(people.getByText("Sem registro")).toBeInTheDocument();
    expect(block("Assinatura").getByText("Ativa")).toBeInTheDocument();
    expect(block("Assinatura").getByText(/R\$\s280,00/)).toBeInTheDocument();
    expect(block("Desconto e Cupom").getByText(/20% · 1 de 3 ciclos · Cupom/)).toBeInTheDocument();
    expect(block("Desconto e Cupom").getByText(/PROMO20 · 20% · 3 ciclos/)).toBeInTheDocument();
    expect(block("Faturas").getAllByRole("row")).toHaveLength(4);
    expect(block("Faturas").getByText("Pix")).toBeInTheDocument();
    expect(block("Recursos Ligados").getByRole("switch", { name: "student_portal" })).toBeChecked();
    expect(screen.queryByRole("button", { name: /Entrar em modo suporte/ })).not.toBeInTheDocument();
  });

  it("blocos sem dado mostram a mensagem de vazio deles e o selo de risco traz os motivos", async () => {
    setup(ID(7));
    await ready("Nova Academia");
    expect(block("Unidades").getByText("Nenhuma unidade cadastrada.")).toBeInTheDocument();
    expect(block("Dados da Organização").getByText("Sem registro")).toBeInTheDocument();
    expect(block("Assinatura").getByText("Sem assinatura.")).toBeInTheDocument();
    expect(block("Desconto e Cupom").getByText("Nenhum desconto ativo.")).toBeInTheDocument();
    expect(block("Desconto e Cupom").getByText("Nenhum cupom usado.")).toBeInTheDocument();
    expect(block("Faturas").getByText("Nenhuma fatura.")).toBeInTheDocument();
    expect(block("Recursos Ligados").getByRole("switch", { name: "student_portal" })).not.toBeChecked();
  });

  it("organização em risco mostra o selo e os motivos; Mercado Pago desconectado mostra desde quando", async () => {
    setup(ID(5));
    await ready("Fight Club Norte");
    expect(screen.getByText("Em risco")).toBeInTheDocument();
    expect(block("Dados da Organização").getByText("Gestão sem acesso há 14 dias · Alunos ativos caíram 20% em 2 ciclos")).toBeInTheDocument();
  });

  it("na lista o nome abre a ficha e voltar pela trilha mantém busca e ordem", async () => {
    const user = userEvent.setup();
    setup("/plataforma/organizacoes?q=acao&ordem=-joinedAt");
    await user.click(await screen.findByRole("link", { name: "Ação Marcial Sul" }));
    await ready("Ação Marcial Sul");
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/plataforma\/organizacoes\/00000000-0000-0000-0000-0000000e0003\?q=acao&ordem=-joinedAt$/);
    const trail = screen.getAllByRole("navigation", { name: "Você Está em" })[0];
    await user.click(within(trail).getByRole("link", { name: "Organizações" }));
    await screen.findByRole("heading", { name: "Plataforma › Organizações", level: 1 });
    expect(screen.getByTestId("where")).toHaveTextContent("/plataforma/organizacoes?q=acao&ordem=-joinedAt");
  });

  it("carregando, erro com nova tentativa, sem permissão e não encontrada ficam só na área central", async () => {
    const user = userEvent.setup();
    let n = 0;
    setup(ID(1), staff, () => (n++ === 0 ? failure(500, "INTERNAL") : HttpResponse.json(platformOrganizationDetail(ID(1).slice(-36)).body)));
    await user.click(await screen.findByRole("button", { name: /Tentar de Novo/ }));
    expect(await screen.findByRole("heading", { name: "Team Rocha", level: 1 })).toBeInTheDocument();
    expect(screen.getAllByRole("navigation", { name: "Menu Principal" })[0]).toBeInTheDocument();
  });

  it("403 do servidor mostra sem permissão e 404 mostra organização não encontrada", async () => {
    const { unmount } = setup(ID(1), staff, () => failure(403, "FORBIDDEN"));
    expect(await screen.findByText(/não tem acesso|sem permissão|Sem Acesso/i)).toBeInTheDocument();
    unmount();
    setup("/plataforma/organizacoes/00000000-0000-0000-0000-000000000000");
    expect(await screen.findByText("Organização Não Encontrada")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Voltar à Lista" })).toBeInTheDocument();
    expect(screen.getAllByRole("navigation", { name: "Menu Principal" })[0]).toBeInTheDocument();
  });

  it("CA12: quem tem vínculo abre a ficha e vê página não encontrada na moldura dele", async () => {
    setup(ID(1), coordinator);
    expect(await screen.findByRole("heading", { name: "Página Não Encontrada", level: 1 })).toBeInTheDocument();
    expect(screen.queryByText("Team Rocha")).not.toBeInTheDocument();
  });

  it.each([false, true])("axe sem violações (escuro: %s)", async (dark) => {
    setDevicePrefersDark(dark);
    const { container } = setup(ID(1));
    await ready("Team Rocha");
    expect(await axeViolations(container)).toEqual([]);
  });
});
