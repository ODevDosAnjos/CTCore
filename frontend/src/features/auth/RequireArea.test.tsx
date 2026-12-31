import { render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { AppRoute } from "@/routes";
import { PermissionsContext } from "@/features/permissions/usePermissions";
import { RequireArea } from "./RequireArea";
import { RequireSession } from "./RequireSession";
import { SessionProvider, type SessionView } from "./SessionProvider";

const L = (id: string, role: string) => ({ id, organizationId: "o", organizationName: "Alfa", role, unitIds: [] });
const account = { id: "a", email: "x@x.com", name: "X" };
const off = { enabled: false, required: false };
const TITLE = "Esta área não está disponível para o seu perfil";

const route: AppRoute = { id: "x", path: "/financeiro", area: "management", roles: ["COORDINATOR", "ADMINISTRATOR"] };

function Path() {
  return <span data-testid="path">{useLocation().pathname}</span>;
}
function setup(view: SessionView | Response, r: AppRoute = route, permissions?: Record<string, string>, functions?: { payables: boolean }) {
  server.use(
    http.get("/api/v1/auth/session", () => (view instanceof Response ? view : HttpResponse.json(view))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: { ...mockPermissions(view instanceof Response ? undefined : view.links.find((l) => l.id === view.activeLinkId)?.role), ...permissions } })),
  );
  return render(
    <ThemeProvider>
    <MemoryRouter initialEntries={[r.path]}>
      <SessionProvider>
        <Path />
        <Routes>
          <Route element={<RequireSession />}>
            <Route path={r.path} element={<PermissionsContext.Provider value={{ status: "ready", permissions: { ...mockPermissions("TEACHER"), ...permissions } as never, functions, retry: () => {} }}><RequireArea route={r}><p>conteudo protegido</p></RequireArea></PermissionsContext.Provider>} />
            <Route path="/" element={<p>inicio</p>} />
          </Route>
        </Routes>
      </SessionProvider>
    </MemoryRouter>
    </ThemeProvider>,
  );
}

describe("RequireArea", () => {
  it("CA2 (#789): professor em rota de gestão vai ao Início e o conteúdo não renderiza", async () => {
    setup({ account, links: [L("l1", "TEACHER")], activeLinkId: "l1", twoFactor: off });
    expect(await screen.findByText("inicio")).toBeInTheDocument();
    expect(screen.getByTestId("path")).toHaveTextContent(/^\/$/);
    expect(screen.queryByText("conteudo protegido")).not.toBeInTheDocument();
  });

  it("#789: rota do Professor com a permissão abre; sem ela mostra o estado sem acesso, sem redirecionar", async () => {
    const own: AppRoute = { id: "y", path: "/agenda/aulas/1/alunos/2", area: "management", permission: "STUDENT_RECORD", teacher: true };
    const teacher = { account, links: [L("l1", "TEACHER")], activeLinkId: "l1", twoFactor: off };
    const { unmount } = setup(teacher, own);
    expect(await screen.findByText("conteudo protegido")).toBeInTheDocument();
    unmount();
    setup(teacher, own, { STUDENT_RECORD: "NONE" });
    expect(await screen.findByRole("heading", { name: TITLE })).toBeInTheDocument();
    expect(screen.getByTestId("path")).toHaveTextContent("/agenda/aulas/1/alunos/2");
  });

  it("RN-ORG-18 (#1274): função desligada mostra o aviso; só o Dono ganha o caminho para ligar, e sem permissão vale a área negada", async () => {
    const own: AppRoute = { id: "z", path: "/contas-a-pagar", area: "management", permission: "COLLECTIONS", fn: "payables" };
    const view = (role: string) => ({ account, links: [L("l1", role)], activeLinkId: "l1", twoFactor: off });
    const full = mockPermissions("COORDINATOR");
    const owner = setup(view("COORDINATOR"), own, full, { payables: false });
    expect(await screen.findByRole("heading", { name: "Função Desligada" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir Funções" })).toHaveAttribute("href", "/configuracoes/academia?aba=funcoes");
    expect(screen.queryByText("conteudo protegido")).not.toBeInTheDocument();
    owner.unmount();
    const assistant = setup(view("ADMINISTRATOR"), own, full, { payables: false });
    expect(await screen.findByRole("heading", { name: "Função Desligada" })).toBeInTheDocument();
    expect(screen.getByText(/Só o Dono liga de novo/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Abrir Funções" })).not.toBeInTheDocument();
    assistant.unmount();
    setup(view("ADMINISTRATOR"), own, { ...full, COLLECTIONS: "NONE" }, { payables: false });
    expect(await screen.findByRole("heading", { name: TITLE })).toBeInTheDocument();
  });

  it("CA3: administrador vê o conteúdo", async () => {
    setup({ account, links: [L("l1", "ADMINISTRATOR")], activeLinkId: "l1", twoFactor: off });
    expect(await screen.findByText("conteudo protegido")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: TITLE })).not.toBeInTheDocument();
  });

  it("CA4: sem vínculo ativo nega", async () => {
    setup({ account, links: [L("l1", "ADMINISTRATOR")], activeLinkId: null, twoFactor: off });
    expect(await screen.findByRole("heading", { name: TITLE })).toBeInTheDocument();
    expect(screen.queryByText("conteudo protegido")).not.toBeInTheDocument();
  });

  it("CA8: erro de sessão mostra ErrorState, não a tela", async () => {
    setup(new Response(null, { status: 500 }));
    expect(await screen.findByRole("button", { name: "Tentar de Novo" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: TITLE })).not.toBeInTheDocument();
  });
});
