import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { UnitScopeProvider, useSelectedUnit, useUnitScope } from "./UnitScopeProvider";
import { queryClient } from "@/lib/queryClient";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";

const A = "00000000-0000-0000-0000-00000000000a";
const one = () => HttpResponse.json({ id: A, name: "Unidade A", coverUrl: null, paymentAccount: null });
const none = () => new HttpResponse(null, { status: 404 });
const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
const NOTICE = "Não foi possível carregar os dados da academia.";
const home = () => screen.findAllByRole("link", { name: /^Início$/i, hidden: true });

function setup(role: string, current: () => Response | Promise<Response>) {
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/units/current", current),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

describe("unidade da academia na moldura (RF-ORG-05)", () => {
  it.each(["COORDINATOR", "ADMINISTRATOR"])("%s não tem seletor de unidade", async (role) => {
    setup(role, one);
    await home();
    expect(screen.queryByRole("button", { name: /^Unidade ativa/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /^Unidade ativa/i })).not.toBeInTheDocument();
    expect(screen.queryByText("Todas as Unidades")).not.toBeInTheDocument();
  });

  it("erro tem aviso e Tentar de Novo sem derrubar a página; 403 não tem aviso", async () => {
    const user = userEvent.setup();
    let fail = true;
    const failing = setup("COORDINATOR", () => (fail ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : one()));
    expect(await screen.findByText(NOTICE, undefined, { timeout: 5000 })).toBeInTheDocument();
    expect((await home())[0]).toBeInTheDocument();
    fail = false;
    await user.click(screen.getAllByRole("button", { name: /^Tentar de Novo$/i })[0]);
    await waitFor(() => expect(screen.queryByText(NOTICE)).not.toBeInTheDocument(), { timeout: 5000 });
    failing.unmount();
    queryClient.clear();
    setup("COORDINATOR", () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }));
    await home();
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const { container } = setup("COORDINATOR", one);
    await home();
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("useSelectedUnit (RNF-58)", () => {
  function Probe() {
    const { status } = useUnitScope();
    const selected = useSelectedUnit();
    return <p>{`${status} ${JSON.stringify(selected)}`}</p>;
  }
  const mount = (current: () => Response) => {
    server.use(
      http.get("/api/v1/auth/session", () => HttpResponse.json(session("COORDINATOR"))),
      http.get("/api/v1/units/current", current),
    );
    render(
      <MemoryRouter>
        <SessionProvider>
          <UnitScopeProvider>
            <Probe />
          </UnitScopeProvider>
        </SessionProvider>
      </MemoryRouter>,
    );
  };

  it("devolve a unidade da academia", async () => {
    mount(one);
    expect(await screen.findByText(`ready ${JSON.stringify({ unitId: A })}`)).toBeInTheDocument();
  });

  it("RN-ORG-20: sem unidade ao alcance não devolve unitId nem valor para todas", async () => {
    mount(none);
    expect(await screen.findByText("ready {}")).toBeInTheDocument();
  });
});
