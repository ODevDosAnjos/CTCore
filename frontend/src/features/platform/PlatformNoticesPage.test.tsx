import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { queryClient } from "@/lib/queryClient";
import { mockPermissions } from "@/mocks/permissions";
import { platformNotices, platformReleaseNotes, resetPlatformNotices } from "@/mocks/platformNotices";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { ThemeProvider } from "@/theme/ThemeProvider";

// RF-PNL-08, CA1 a CA4 e CA9 a CA11 na tela: só o Dono; abas em ?aba=; os quatro estados; erro do servidor sem fechar a janela.
const session = (role: "OWNER" | "SUPPORT"): SessionView => ({
  account: { id: "a", email: "plataforma@x.example", name: "Vitor Lima" },
  links: [],
  activeLinkId: null,
  twoFactor: { enabled: true, required: true },
  platform: { role },
});

function setup(path: string, role: "OWNER" | "SUPPORT" = "OWNER", over: Parameters<typeof server.use> = []) {
  resetPlatformNotices();
  queryClient.clear();
  const body = async (request: Request, method: string) => (method === "GET" || method === "DELETE" ? {} : ((await request.json().catch(() => ({}))) as Record<string, unknown>));
  const out = (r: { status: number; body?: unknown }) => (r.body ? HttpResponse.json(r.body, { status: r.status }) : new HttpResponse(null, { status: r.status }));
  server.use(
    ...over,
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions("COORDINATOR") })),
    http.get("/api/v1/platform/notices", () => out(platformNotices(role, "GET", null, false, {}))),
    http.post("/api/v1/platform/notices", async ({ request }) => out(platformNotices(role, "POST", null, false, await body(request, "POST")))),
    http.put("/api/v1/platform/notices/:id", async ({ request, params }) => out(platformNotices(role, "PUT", String(params.id), false, await body(request, "PUT")))),
    http.post("/api/v1/platform/notices/:id/end", ({ params }) => out(platformNotices(role, "POST", String(params.id), true, {}))),
    http.get("/api/v1/platform/release-notes", () => out(platformReleaseNotes(role, "GET", null, {}))),
    http.post("/api/v1/platform/release-notes", async ({ request }) => out(platformReleaseNotes(role, "POST", null, await body(request, "POST")))),
    http.delete("/api/v1/platform/release-notes/:id", ({ params }) => out(platformReleaseNotes(role, "DELETE", String(params.id), {}))),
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

describe("PlatformNoticesPage (RF-PNL-08)", () => {
  it("Dono vê os avisos com período, e-mail e situação, e o item no menu", async () => {
    setup("/plataforma/avisos");
    expect(await screen.findByRole("heading", { name: "Plataforma › Avisos e Novidades", level: 1 })).toBeInTheDocument();
    const row = within((await screen.findByText("Manutenção programada")).closest("tr")!);
    expect(row.getByText("Enviado")).toBeInTheDocument();
    expect(row.getByText("No ar")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Avisos e Novidades" }).length).toBeGreaterThan(0);
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it("Suporte não vê o item do menu e o servidor responde sem permissão", async () => {
    setup("/plataforma/avisos", "SUPPORT");
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Avisos e Novidades" })).not.toBeInTheDocument();
  });

  it.each([["/plataforma/avisos", "Novo aviso"], ["/plataforma/avisos?aba=notas", "Nova nota"]])("issue 1200 CA7: em %s o Suporte não vê o botão %s", async (path, button) => {
    setup(path, "SUPPORT");
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: button })).toBeNull();
  });

  it("publica um aviso: o servidor recusa o título curto sem fechar a janela e aceita o certo", async () => {
    const user = userEvent.setup();
    setup("/plataforma/avisos");
    await user.click(await screen.findByRole("button", { name: "Novo aviso" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(dialog.getByLabelText(/Título/), "ab");
    await user.type(dialog.getByLabelText(/Texto/), "Texto do aviso novo");
    await user.click(dialog.getByRole("button", { name: "Publicar" }));
    expect(await dialog.findByText("Informe o título (de 3 a 120 caracteres).")).toBeInTheDocument();
    await user.type(dialog.getByLabelText(/Título/), "c");
    await user.click(dialog.getByRole("button", { name: "Publicar" }));
    expect(await screen.findByText("Aviso publicado.")).toBeInTheDocument();
    expect(await screen.findByText("abc")).toBeInTheDocument();
  });

  it("encerra um aviso no ar e ele perde as ações", async () => {
    const user = userEvent.setup();
    setup("/plataforma/avisos");
    await user.click(await screen.findByRole("button", { name: "Encerrar Manutenção programada" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Encerrar" }));
    expect(await screen.findByText("Aviso encerrado.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Encerrar Manutenção programada" })).not.toBeInTheDocument();
  });

  it("a aba de notas abre por ?aba=notas, cria e apaga uma nota", async () => {
    const user = userEvent.setup();
    setup("/plataforma/avisos?aba=notas");
    expect(await screen.findByText("Cobranças mais claras")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Nova nota" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.selectOptions(dialog.getByLabelText(/Área do sistema/), "reports");
    await user.type(dialog.getByLabelText(/Título/), "Relatório novo");
    await user.type(dialog.getByLabelText(/Texto/), "Agora tem filtro por unidade.");
    await user.click(dialog.getByRole("button", { name: "Publicar" }));
    expect(await screen.findByText("Relatório novo")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Apagar Relatório novo" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Apagar" }));
    expect(await screen.findByText("Nota apagada.")).toBeInTheDocument();
    expect(screen.queryByText("Relatório novo")).not.toBeInTheDocument();
  });

  it("sem avisos mostra o estado vazio", async () => {
    setup("/plataforma/avisos", "OWNER", [http.get("/api/v1/platform/notices", () => HttpResponse.json([]))]);
    expect(await screen.findByText("Nenhum Aviso")).toBeInTheDocument();
  });

  it("erro 500 mostra o estado de erro", async () => {
    setup("/plataforma/avisos", "OWNER", [http.get("/api/v1/platform/notices", () => new HttpResponse(null, { status: 500 }))]);
    expect(await screen.findByRole("button", { name: /Tentar de Novo/i })).toBeInTheDocument();
  });
});
