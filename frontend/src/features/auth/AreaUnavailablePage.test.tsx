import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { SessionProvider, type SessionView } from "./SessionProvider";

const L = (id: string, role: string) => ({ id, organizationId: "o", organizationName: "Alfa", role, unitIds: [] });
const account = { id: "a", email: "x@x.com", name: "X" };
const off = { enabled: false, required: false };
const TITLE = "Esta área não está disponível para o seu perfil";

function setup(view: SessionView | null, path = "/sem-acesso") {
  server.use(
    http.get("/api/v1/auth/session", () =>
      view ? HttpResponse.json(view) : HttpResponse.json({ code: "UNAUTHENTICATED", message: "m", changed: false, fields: [], traceId: "t" }, { status: 401 }),
    ),
    http.get("/api/v1/auth/login", () => HttpResponse.json({})),
    http.get("/api/v1/permissions", () =>
      HttpResponse.json({ permissions: mockPermissions(view?.links.find((l) => l.id === view.activeLinkId)?.role) }),
    ),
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
const one: SessionView = { account, links: [L("l1", "TEACHER")], activeLinkId: "l1", twoFactor: off };
const two: SessionView = { account, links: [L("l1", "TEACHER"), L("l2", "STUDENT")], activeLinkId: "l1", twoFactor: off };

describe("AreaUnavailablePage", () => {
  it("CA1, CA9: título, texto e link para o Início, sem citar recurso", async () => {
    setup(one);
    expect(await screen.findByRole("heading", { level: 1, name: TITLE })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByText(/fale com o Administrador da sua unidade/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ir para o Início" })).toHaveAttribute("href", "/");
  });

  it("CA10 (#476): Professor em /cobrancas vê o texto da área, Voltar ao Início e Ver minhas turmas dentro do menu e da barra; fora de Cobranças vale o texto geral", async () => {
    const { unmount } = setup(one, "/cobrancas");
    await screen.findByRole("heading", { level: 1, name: TITLE });
    expect(await screen.findByRole("navigation", { name: "Menu principal" })).toBeInTheDocument();
    expect(screen.getByText(/^Valores e cobranças ficam com a gestão da unidade./)).toBeInTheDocument();
    // Sem item marcado (CA13 da #675) a barra do celular também traz o "Voltar ao Início"; o da tela é o do corpo.
    expect(within(screen.getByRole("main")).getByRole("link", { name: "Voltar ao Início" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "Ver minhas turmas" })).toHaveAttribute("href", "/turmas");
    unmount();
    setup(one);
    await screen.findByRole("heading", { level: 1, name: TITLE });
    expect(screen.queryByText(/Valores e cobranças/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ir para o Início" })).toBeInTheDocument();
  });

  it("CA5: Professor vê o estado dentro do menu e da barra do app", async () => {
    setup(one);
    await screen.findByRole("heading", { name: TITLE });
    expect(await screen.findByRole("navigation", { name: "Menu principal" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ir para o Início" })).toHaveClass("w-full");
  });

  it("CA5: Aluno vê o estado na casca do portal, sem o menu da gestão", async () => {
    server.use(http.get("/api/v1/portal/term", () => HttpResponse.json([])), http.get("/api/v1/portal/shell", () => HttpResponse.json({ organization: { name: "Alfa", logoUrl: null }, reduced: false, unreadAnnouncements: 0, unit: null })));
    setup({ account, links: [L("l3", "STUDENT")], activeLinkId: "l3", twoFactor: off });
    await screen.findByRole("heading", { name: TITLE });
    expect(screen.queryByRole("navigation", { name: "Menu principal" })).not.toBeInTheDocument();
    expect((await screen.findAllByRole("link", { name: /Financeiro/ })).length).toBeGreaterThan(0);
  });

  it("CA5: sem sessão vai ao login com next", async () => {
    setup(null);
    await waitFor(() => expect(screen.queryByRole("heading", { name: TITLE })).not.toBeInTheDocument());
    expect(await screen.findByRole("button", { name: "Entrar" })).toBeInTheDocument();
  });

  it("CA6: Ir para o Início leva a /; troca só com mais de um vínculo", async () => {
    const user = userEvent.setup();
    setup(two);
    await screen.findByRole("heading", { name: TITLE });
    await user.click(screen.getByRole("button", { name: /Menu da conta/ }));
    expect(screen.getByRole("menuitem", { name: "Trocar academia ou área" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("link", { name: "Ir para o Início" }));
    expect(await screen.findByRole("heading", { name: "Bem-vindo ao ctcore" })).toBeInTheDocument();
  });

  it("CA6: com um vínculo não há troca", async () => {
    setup(one);
    await screen.findByRole("heading", { name: TITLE });
    expect(screen.queryByRole("button", { name: "Trocar academia ou área" })).not.toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA7: axe a 360 px no tema %s e foco no título", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    setup(two);
    const h1 = await screen.findByRole("heading", { name: TITLE });
    await waitFor(() => expect(h1).toHaveFocus());
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
