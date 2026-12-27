import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { queryClient } from "@/lib/queryClient";
import { mockPermissions } from "@/mocks/permissions";
import { platformCoupons, resetPlatformCoupons, setMockCoupons } from "@/mocks/platformCoupons";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { ThemeProvider } from "@/theme/ThemeProvider";

// RF-PNL-12 na tela (CA1, CA2, CA5 a CA7, CA10): só o Dono; quatro estados; validação, travas e desativação.
const session = (role: "OWNER" | "SUPPORT"): SessionView => ({
  account: { id: "a", email: "plataforma@x.example", name: "Vitor Lima" },
  links: [],
  activeLinkId: null,
  twoFactor: { enabled: true, required: true },
  platform: { role },
});

function setup(role: "OWNER" | "SUPPORT" = "OWNER", over: Parameters<typeof server.use> = []) {
  resetPlatformCoupons();
  queryClient.clear();
  const out = (r: { status: number; body?: unknown }) => (r.body ? HttpResponse.json(r.body, { status: r.status }) : new HttpResponse(null, { status: r.status }));
  const body = async (request: Request) => (await request.json().catch(() => ({}))) as Record<string, unknown>;
  server.use(
    ...over,
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions("COORDINATOR") })),
    http.get("/api/v1/platform/coupons", () => out(platformCoupons(role, "GET", null, false, {}))),
    http.post("/api/v1/platform/coupons", async ({ request }) => out(platformCoupons(role, "POST", null, false, await body(request)))),
    http.put("/api/v1/platform/coupons/:id", async ({ request, params }) => out(platformCoupons(role, "PUT", String(params.id), false, await body(request)))),
    http.post("/api/v1/platform/coupons/:id/deactivation", ({ params }) => out(platformCoupons(role, "POST", String(params.id), true, {}))),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/plataforma/cupons"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const row = async (code: string) => within((await screen.findByText(code)).closest("tr")!);
const openMenu = async (user: ReturnType<typeof userEvent.setup>, code: string, action: string) => {
  await user.click(await screen.findByRole("button", { name: `Ações do cupom ${code}` }));
  await user.click(await screen.findByRole("menuitem", { name: action }));
};

describe("PlatformCouponsPage (RF-PNL-12)", () => {
  it("CA7: lista com desconto, usos, situação e a organização com link para a ficha, sem violação de axe", async () => {
    setup();
    expect(await screen.findByRole("heading", { name: "Plataforma › Cupons", level: 1 })).toBeInTheDocument();
    const used = await row("BEMVINDO10");
    expect(used.getByText("10%")).toBeInTheDocument();
    expect(used.getByText("1 uso")).toBeInTheDocument();
    expect(used.getByRole("link", { name: "Team Rocha" })).toHaveAttribute("href", "/plataforma/organizacoes/00000000-0000-0000-0000-0000000e0001");
    expect((await row("VERAO50")).getByText("0 de 20 usos")).toBeInTheDocument();
    expect((await row("ABERTURA")).getByText("Vencido")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Cupons" }).length).toBeGreaterThan(0);
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it("CA1: o Suporte não vê o item do menu e a tela fica sem permissão", async () => {
    setup("SUPPORT");
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Cupons" })).not.toBeInTheDocument();
  });

  it("CA10: vazio com Novo cupom e erro com Tentar de novo", async () => {
    setup("OWNER", [http.get("/api/v1/platform/coupons", () => HttpResponse.json([]), { once: true })]);
    expect(await screen.findByText("Nenhum Cupom")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Novo cupom" })).toBeInTheDocument();
  });

  it("CA10: erro ao carregar", async () => {
    setup("OWNER", [http.get("/api/v1/platform/coupons", () => new HttpResponse(null, { status: 500 }))]);
    expect(await screen.findByRole("button", { name: "Tentar de Novo" })).toBeInTheDocument();
  });

  it("CA2, CA10: valida antes de enviar, mostra o erro do servidor no campo e cria", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole("button", { name: "Novo cupom" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.click(dialog.getByRole("button", { name: "Criar" }));
    expect(dialog.getByText("Use de 3 a 30 letras e números, sem acento nem espaço.")).toBeInTheDocument();
    expect(dialog.getByText("Informe o valor do desconto.")).toBeInTheDocument();
    await user.type(dialog.getByLabelText(/^Código/), "bemvindo10");
    await user.type(dialog.getByLabelText(/^Valor/), "15");
    await user.click(dialog.getByRole("button", { name: "Criar" }));
    expect(await dialog.findByText("Já existe um cupom com este código.")).toBeInTheDocument();
    await user.clear(dialog.getByLabelText(/^Código/));
    await user.type(dialog.getByLabelText(/^Código/), "BemVindo15");
    await user.type(dialog.getByLabelText(/^Número de ciclos/), "3");
    await user.click(dialog.getByRole("button", { name: "Criar" }));
    expect(await screen.findByText("Cupom criado.")).toBeInTheDocument();
    const created = await row("BEMVINDO15");
    for (const text of ["15%", "3", "0 usos", "Ativo"]) expect(created.getByText(text)).toBeInTheDocument();
  });

  it("CA5: cupom usado abre com os quatro campos travados e a explicação", async () => {
    const user = userEvent.setup();
    setup();
    await openMenu(user, "BEMVINDO10", "Editar");
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText(/Um cadastro já usou este cupom/)).toBeInTheDocument();
    for (const label of [/^Código/, /^Tipo/, /^Valor/, /^Número de ciclos/]) expect(dialog.getByLabelText(label)).toBeDisabled();
    await user.type(dialog.getByLabelText(/^Limite de usos/), "5");
    await user.click(dialog.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Cupom salvo.")).toBeInTheDocument();
    expect(await screen.findByText("1 de 5 usos")).toBeInTheDocument();
  });

  it("CA6: desativa com confirmação e a ação some", async () => {
    const user = userEvent.setup();
    setup();
    await openMenu(user, "VERAO50", "Desativar");
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Sim, Desativar" }));
    expect(await screen.findByText("Cupom desativado.")).toBeInTheDocument();
    expect(await (await row("VERAO50")).findByText("Desativado")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ações do cupom VERAO50" }));
    expect(screen.queryByRole("menuitem", { name: "Desativar" })).not.toBeInTheDocument();
  });

  it("CA10: abaixo de 640 px vira cartões", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(max-width: 639px)", media: query, addEventListener: () => {}, removeEventListener: () => {} }));
    setup();
    expect(await screen.findByText("VERAO50")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    vi.unstubAllGlobals();
    setMockCoupons([]);
  });
});
