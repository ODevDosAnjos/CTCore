import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { queryClient } from "@/lib/queryClient";
import { mockPermissions } from "@/mocks/permissions";
import { platformTeam, resetPlatformTeam } from "@/mocks/platformTeam";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { ThemeProvider } from "@/theme/ThemeProvider";

// RF-PNL-11 na tela (CA1, CA7, CA9): só o Dono; quatro estados; convite e desativação.
const session = (role: "OWNER" | "SUPPORT"): SessionView => ({
  account: { id: "00000000-0000-0000-0000-0000000000a1", email: "plataforma@exemplo.com", name: "Vitor Lima" },
  links: [],
  activeLinkId: null,
  twoFactor: { enabled: true, required: true },
  platform: { role },
});

function setup(role: "OWNER" | "SUPPORT" = "OWNER", over: Parameters<typeof server.use> = []) {
  resetPlatformTeam();
  queryClient.clear();
  const out = (r: { status: number; body?: unknown }) => (r.body ? HttpResponse.json(r.body, { status: r.status }) : new HttpResponse(null, { status: r.status }));
  server.use(
    ...over,
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions("COORDINATOR") })),
    http.get("/api/v1/platform/staff", () => out(platformTeam(role, "GET", null, {}))),
    http.post("/api/v1/platform/staff", async ({ request }) => out(platformTeam(role, "POST", null, (await request.json()) as Record<string, unknown>))),
    http.post("/api/v1/platform/staff/:id/deactivation", ({ params }) => out(platformTeam(role, "POST", String(params.id), {}))),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/plataforma/equipe"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const row = async (email: string) => within((await screen.findByText(email)).closest("tr")!);

describe("PlatformTeamPage (RF-PNL-11)", () => {
  it("CA1, CA7: lista os cinco dados; a própria linha não tem ações; sem violação de axe", async () => {
    setup();
    expect(await screen.findByRole("heading", { name: "Plataforma › Equipe", level: 1 })).toBeInTheDocument();
    const carla = await row("carla@exemplo.com");
    for (const text of ["Carla Nunes", "Suporte", "Pendente", "Nunca entrou"]) expect(carla.getByText(text)).toBeInTheDocument();
    expect((await row("plataforma@exemplo.com")).queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Equipe" }).length).toBeGreaterThan(0);
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it("CA1: o Suporte não vê o item do menu e a tela fica sem permissão", async () => {
    setup("SUPPORT");
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Equipe" })).not.toBeInTheDocument();
  });

  it("CA9: vazio com Convidar", async () => {
    setup("OWNER", [http.get("/api/v1/platform/staff", () => HttpResponse.json([]))]);
    expect(await screen.findByText("Nenhuma Pessoa")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Convidar" })).toBeInTheDocument();
  });

  it("CA9: erro ao carregar", async () => {
    setup("OWNER", [http.get("/api/v1/platform/staff", () => new HttpResponse(null, { status: 500 }))]);
    expect(await screen.findByRole("button", { name: "Tentar de Novo" })).toBeInTheDocument();
  });

  it("CA4, CA5, CA9: valida antes de enviar, mostra as recusas do servidor e convida", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole("button", { name: "Convidar" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText(/duas etapas/)).toBeInTheDocument();
    const send = () => user.click(dialog.getByRole("button", { name: "Enviar Convite" }));
    await send();
    expect(dialog.getByText("Informe o nome, com até 120 caracteres.")).toBeInTheDocument();
    expect(dialog.getByText("Informe um e-mail válido.")).toBeInTheDocument();
    await user.type(dialog.getByLabelText(/^Nome/), "Bia Teste");
    await user.type(dialog.getByLabelText(/^E-mail/), "ana@exemplo.com");
    await send();
    expect(await dialog.findByText(/tem vínculo com uma academia/)).toBeInTheDocument();
    await user.clear(dialog.getByLabelText(/^E-mail/));
    await user.type(dialog.getByLabelText(/^E-mail/), "carla@exemplo.com");
    await send();
    expect(await dialog.findByText("Essa pessoa já faz parte da equipe.")).toBeInTheDocument();
    await user.clear(dialog.getByLabelText(/^E-mail/));
    await user.type(dialog.getByLabelText(/^E-mail/), "bia@exemplo.com");
    await send();
    expect(await screen.findByText("Convite enviado.")).toBeInTheDocument();
    expect((await row("bia@exemplo.com")).getByText("Suporte")).toBeInTheDocument();
  });

  it("CA7: desativa com confirmação e a linha some", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole("button", { name: "Ações de Carla Nunes" }));
    await user.click(await screen.findByRole("menuitem", { name: "Desativar" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Sim, Desativar" }));
    expect(await screen.findByText("Acesso desativado.")).toBeInTheDocument();
    await vi.waitFor(() => expect(screen.queryByText("carla@exemplo.com")).not.toBeInTheDocument());
  });

  it("CA9: abaixo de 640 px vira cartões", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(max-width: 639px)", media: query, addEventListener: () => {}, removeEventListener: () => {} }));
    setup();
    expect(await screen.findByText("carla@exemplo.com")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});
