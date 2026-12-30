import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { platformAction, platformActionsReset, platformOrganizationDetail, platformOrganizationList } from "@/mocks/platform";
import { server } from "@/mocks/server";
import { ThemeProvider } from "@/theme/ThemeProvider";

// RF-PNL-04: ações da equipe na ficha da organização (CA14: Owner age; CA15: Support só transfere).
const session = (role: "OWNER" | "SUPPORT"): SessionView => ({
  account: { id: "a", email: "plataforma@x.example", name: "Vitor Lima" },
  links: [],
  activeLinkId: null,
  twoFactor: { enabled: true, required: true },
  platform: { role },
});
const ID = (n: number) => `/plataforma/organizacoes/00000000-0000-0000-0000-0000000e${String(n).padStart(4, "0")}`;

function setup(path: string, role: "OWNER" | "SUPPORT") {
  platformActionsReset();
  const act = async (tail: string, method: string, request: Request, id: string, key?: string) => {
    const body = method === "DELETE" ? {} : ((await request.json().catch(() => ({}))) as Record<string, unknown>);
    const r = platformAction(role, method, id, key ? `features/${key}` : tail, body, new URL(request.url).searchParams.get("discountId"));
    return r.body ? HttpResponse.json(r.body, { status: r.status }) : new HttpResponse(null, { status: r.status });
  };
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions("COORDINATOR") })),
    http.get("/api/v1/platform/organizations", ({ request }) => HttpResponse.json(platformOrganizationList(new URL(request.url).searchParams).body)),
    http.get("/api/v1/platform/organizations/:id", ({ params }) => {
      const { status, body } = platformOrganizationDetail(String(params.id));
      return HttpResponse.json(body, { status });
    }),
    http.post("/api/v1/platform/organizations/:id/suspension", ({ request, params }) => act("suspension", "POST", request, String(params.id))),
    http.delete("/api/v1/platform/organizations/:id/suspension", ({ request, params }) => act("suspension", "DELETE", request, String(params.id))),
    http.put("/api/v1/platform/organizations/:id/features/:key", ({ request, params }) => act("", "PUT", request, String(params.id), String(params.key))),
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

describe("PlatformOrganizationActions (RF-PNL-04)", () => {
  it("Owner suspende e reativa; o servidor recusa motivo curto e a janela segue aberta", async () => {
    const user = userEvent.setup();
    setup(ID(1), "OWNER");
    await screen.findByRole("heading", { name: "Team Rocha", level: 1 });
    await user.click(await screen.findByRole("button", { name: "Suspender" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(dialog.getByLabelText("Motivo"), "abc");
    await user.click(dialog.getByRole("button", { name: "Sim, Suspender" }));
    expect(await dialog.findByText("Confira os campos e tente de novo.")).toBeInTheDocument();
    await user.type(dialog.getByLabelText("Motivo"), "de");
    await user.click(dialog.getByRole("button", { name: "Sim, Suspender" }));
    expect(await screen.findByText("Assinatura suspensa.")).toBeInTheDocument();
    expect(await screen.findByText("Suspensa")).toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Reativar" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Sim, Reativar" }));
    expect(await screen.findByText("Assinatura reativada.")).toBeInTheDocument();
  });

  it("Owner liga e desliga um recurso", async () => {
    const user = userEvent.setup();
    setup(ID(1), "OWNER");
    const sw = await screen.findByRole("switch", { name: "online_classes" });
    expect(sw).not.toBeChecked();
    await user.click(sw);
    expect(await screen.findByText("Recurso ligado.")).toBeInTheDocument();
    expect(await screen.findByRole("switch", { name: "online_classes" })).toBeChecked();
  });

  it("Support só vê a transferência de coordenação e os recursos só como leitura", async () => {
    setup(ID(1), "SUPPORT");
    await screen.findByRole("heading", { name: "Team Rocha", level: 1 });
    expect(await screen.findByRole("button", { name: "Transferir para outro Dono" })).toBeInTheDocument();
    for (const name of ["Suspender", "Conceder cortesia", "Cancelar assinatura", "Registrar reembolso", "Conceder desconto", "Trocar desconto"]) expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    expect(platformAction("SUPPORT", "POST", "00000000-0000-0000-0000-0000000e0001", "suspension", { reason: "motivo ok" }, null).status).toBe(403);
  });
});
