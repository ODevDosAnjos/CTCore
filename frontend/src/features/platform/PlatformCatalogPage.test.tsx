import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { queryClient } from "@/lib/queryClient";
import { mockPermissions } from "@/mocks/permissions";
import { platformCatalog, resetPlatformCatalog } from "@/mocks/platformCatalog";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { ThemeProvider } from "@/theme/ThemeProvider";

// RF-PNL-05 na tela (CA1, CA2, CA5, CA7 a CA9, CA11): só o Dono; quatro estados; criar, incluir, recusar e graduação.
const session = (role: "OWNER" | "SUPPORT"): SessionView => ({
  account: { id: "a", email: "plataforma@x.example", name: "Vitor Lima" },
  links: [],
  activeLinkId: null,
  twoFactor: { enabled: true, required: true },
  platform: { role },
});

function setup(role: "OWNER" | "SUPPORT" = "OWNER", over: Parameters<typeof server.use> = []) {
  resetPlatformCatalog();
  queryClient.clear();
  const answer = async (request: Request, id: string | null) => {
    const { pathname } = new URL(request.url);
    const body = request.method === "GET" ? {} : ((await request.json().catch(() => ({}))) as Record<string, unknown>);
    const r = platformCatalog(role, request.method, pathname, id, body);
    return r.body ? HttpResponse.json(r.body, { status: r.status }) : new HttpResponse(null, { status: r.status });
  };
  server.use(
    ...over,
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions("COORDINATOR") })),
    http.get("/api/v1/platform/modalities", ({ request }) => answer(request, null)),
    http.post("/api/v1/platform/modalities", ({ request }) => answer(request, null)),
    http.put("/api/v1/platform/modalities/:id/default-levels", ({ request, params }) => answer(request, String(params.id))),
    http.post("/api/v1/platform/modality-requests/:id/dismissal", ({ request, params }) => answer(request, String(params.id))),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/plataforma/catalogo"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const row = async (text: string) => within((await screen.findByText(text)).closest("tr")!);

describe("PlatformCatalogPage (RF-PNL-05)", () => {
  it("CA2, CA7: pedidos e catálogo com a graduação e o uso, sem violação de axe", async () => {
    setup();
    expect(await screen.findByRole("heading", { name: "Plataforma › Catálogo de Modalidades", level: 1 })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Pedidos de Modalidade Nova (2)" })).toBeInTheDocument();
    expect((await row("Sambo")).getByText("Team Rocha")).toBeInTheDocument();
    const jiu = await row("Jiu-Jitsu");
    expect(jiu.getByText("20 níveis")).toBeInTheDocument();
    expect(jiu.getByText("12")).toBeInTheDocument();
    expect((await row("Boxe")).getByText("Sem graduação")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Catálogo" }).length).toBeGreaterThan(0);
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it("CA1: o Suporte não vê o item do menu e a tela fica sem permissão", async () => {
    setup("SUPPORT");
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Catálogo" })).not.toBeInTheDocument();
  });

  it("CA11: erro com Tentar de novo", async () => {
    setup("OWNER", [http.get("/api/v1/platform/modalities", () => new HttpResponse(null, { status: 500 }))]);
    expect(await screen.findByRole("button", { name: "Tentar de Novo" })).toBeInTheDocument();
  });

  it("CA11: sem pedidos e sem modalidades", async () => {
    setup("OWNER", [http.get("/api/v1/platform/modalities", () => HttpResponse.json({ modalities: [], requests: [] }))]);
    expect(await screen.findByText("Nenhum pedido em aberto")).toBeInTheDocument();
    expect(screen.getByText("Nenhuma Modalidade")).toBeInTheDocument();
  });

  it("CA3, CA4: cria com o erro do servidor no campo", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole("button", { name: "Nova modalidade" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(dialog.getByLabelText(/^Nome da modalidade/), "judo");
    await user.click(dialog.getByRole("button", { name: "Criar" }));
    expect(await dialog.findByText("Já existe uma modalidade com este nome.")).toBeInTheDocument();
    await user.clear(dialog.getByLabelText(/^Nome da modalidade/));
    await user.type(dialog.getByLabelText(/^Nome da modalidade/), "Luta Marajoara");
    await user.click(dialog.getByRole("button", { name: "Criar" }));
    expect(await screen.findByText("Modalidade criada.")).toBeInTheDocument();
    expect(await screen.findByText("Luta Marajoara")).toBeInTheDocument();
  });

  it("CA8, CA9: inclui um pedido e recusa o outro", async () => {
    const user = userEvent.setup();
    setup();
    await user.click((await row("Sambo")).getByRole("button", { name: "Incluir no catálogo" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByLabelText(/^Nome da modalidade/)).toHaveValue("Sambo");
    await user.click(dialog.getByRole("button", { name: "Sim, Incluir" }));
    expect(await screen.findByText("Modalidade incluída no catálogo.")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Pedidos de Modalidade Nova (1)" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Ações do pedido Aikido" }));
    await user.click(await screen.findByRole("menuitem", { name: "Recusar" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Sim, Recusar" }));
    expect(await screen.findByText("Pedido recusado.")).toBeInTheDocument();
    expect(await screen.findByText("Nenhum pedido em aberto")).toBeInTheDocument();
  });

  it("CA5: edita a graduação padrão; o erro abre a linha do nível", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole("button", { name: "Editar graduação de Wrestling" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.queryByText(/Sem faixa etária/)).not.toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: /Adicionar/ }));
    await user.click(dialog.getByRole("button", { name: "Salvar" }));
    await user.type(dialog.getByLabelText("Nome do nível 1"), "Branca");
    // O jsdom não resolve o token da cor inicial.
    fireEvent.change(dialog.getByLabelText("Cor do nível 1"), { target: { value: "#112233" } });
    await user.click(dialog.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Graduação padrão salva.")).toBeInTheDocument();
    expect(await (await row("Wrestling")).findByText("1 nível")).toBeInTheDocument();
  });

  it("CA11: abaixo de 640 px vira cartões", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(max-width: 639px)", media: query, addEventListener: () => {}, removeEventListener: () => {} }));
    setup();
    expect(await screen.findByText("Jiu-Jitsu")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});
