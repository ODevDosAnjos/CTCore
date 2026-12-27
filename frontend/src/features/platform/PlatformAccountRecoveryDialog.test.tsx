import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { queryClient } from "@/lib/queryClient";
import { mockPermissions } from "@/mocks/permissions";
import { platformOrganizationList } from "@/mocks/platform";
import { platformAccounts, resetPlatformAccounts } from "@/mocks/platformAccounts";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";

// RF-PNL-14 (#1176): recuperar o acesso de uma conta, a partir de Plataforma › Organizações.
const OPEN = "Recuperar Acesso de uma Conta";
const session = (role: "OWNER" | "SUPPORT"): SessionView => ({
  account: { id: "00000000-0000-0000-0000-0000000000a1", email: "plataforma@exemplo.com", name: "Vitor Lima" },
  links: [],
  activeLinkId: null,
  twoFactor: { enabled: true, required: true },
  platform: { role },
});
const failure = (status: number, code: string, field?: string) => HttpResponse.json({ code, message: "x", changed: false, fields: field ? [{ field, message: "x" }] : [], traceId: "t" }, { status });
const out = (r: { status: number; body?: unknown }) => (r.body ? HttpResponse.json(r.body, { status: r.status }) : new HttpResponse(null, { status: r.status }));

let sent: { body: unknown; token: string | null }[] = [];
let reauths: unknown[] = [];

function setup(role: "OWNER" | "SUPPORT" = "OWNER", over: Parameters<typeof server.use> = []) {
  resetPlatformAccounts();
  queryClient.clear();
  sent = [];
  reauths = [];
  server.use(
    ...over,
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions("COORDINATOR") })),
    http.get("/api/v1/platform/organizations", ({ request }) => out(platformOrganizationList(new URL(request.url).searchParams))),
    http.post("/api/v1/auth/reauth", async ({ request }) => {
      reauths.push(await request.json());
      return HttpResponse.json({ reauthToken: "token-de-confirmacao", expiresAt: "2026-12-27T12:05:00Z" });
    }),
    http.post("/api/v1/platform/accounts/lookup", async ({ request }) => out(platformAccounts(role, null, (await request.json()) as Record<string, unknown>, null))),
    http.post("/api/v1/platform/accounts/:id/two-factor/reset", async ({ request, params }) => {
      const body = (await request.json()) as Record<string, unknown>;
      const token = request.headers.get("X-Reauth-Token");
      sent.push({ body, token });
      return out(platformAccounts(role, String(params.id), body, token));
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/plataforma/organizacoes"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

type User = ReturnType<typeof userEvent.setup>;
const dialog = () => screen.findByRole("dialog", { name: OPEN });

async function search(user: User, email: string) {
  await user.click(await screen.findByRole("button", { name: OPEN }));
  await user.type(within(await dialog()).getByLabelText(/E-mail da Conta/), email);
  await user.click(within(await dialog()).getByRole("button", { name: "Buscar" }));
}
async function fill(user: User) {
  const d = within(await dialog());
  await user.selectOptions(await d.findByLabelText(/^Motivo/), "DEVICE_LOST");
  await user.selectOptions(d.getByLabelText(/Documento Conferido/), "CNH");
  await user.click(d.getByRole("button", { name: "Continuar" }));
}
async function confirm(user: User) {
  const d = within(await screen.findByRole("dialog", { name: "Confirme que É Você" }));
  await user.type(d.getByLabelText("Senha"), "segredo123");
  await user.type(d.getByLabelText("Código do App ou de Reserva"), "123456");
  await user.click(d.getByRole("button", { name: "Confirmar" }));
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe("Recuperar acesso de uma conta (RF-PNL-14)", () => {
  it("CA15: o Suporte não vê a ação", async () => {
    setup("SUPPORT");
    await screen.findByText("Team Rocha");
    expect(screen.queryByRole("button", { name: OPEN })).not.toBeInTheDocument();
  });

  it("CA16, CA17: busca, confere, confirma a identidade e desliga; nada sensível fica guardado no navegador", async () => {
    const log = vi.spyOn(console, "log");
    const user = userEvent.setup();
    setup();
    await search(user, "duas@exemplo.com");
    const d = within(await dialog());
    expect(await d.findByText(/Coordenador · Academia Alfa/)).toBeInTheDocument();
    expect(d.getByText("Ana Lima")).toBeInTheDocument();
    expect(d.getByText(/As duas etapas e a senha deixam de valer/)).toBeInTheDocument();
    expect(d.getByText(/Não anote o número nem guarde a imagem/)).toBeInTheDocument();
    await fill(user);
    // Uma janela de cada vez: a confirmação entra no lugar, não por cima.
    expect(await screen.findByRole("dialog", { name: "Confirme que É Você" })).toBeInTheDocument();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    await confirm(user);
    expect(await screen.findByText("Duas etapas desligadas. Ana Lima recebeu um e-mail para criar a senha nova.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(reauths).toEqual([{ action: "RESET_TWO_FACTOR", password: "segredo123", code: "123456" }]);
    expect(sent).toEqual([{ body: { reason: "DEVICE_LOST", documentKind: "CNH" }, token: "token-de-confirmacao" }]);
    const stored = JSON.stringify([{ ...localStorage }, { ...sessionStorage }]);
    for (const secret of ["segredo123", "123456", "token-de-confirmacao", "duas@exemplo.com"]) expect(stored).not.toContain(secret);
    expect(log).not.toHaveBeenCalled();
  });

  it("CA16: e-mail mal formado e conta inexistente avisam no campo", async () => {
    const user = userEvent.setup();
    setup();
    await search(user, "ana");
    const d = within(await dialog());
    expect(await d.findByText("Informe um e-mail válido.")).toBeInTheDocument();
    await user.type(d.getByLabelText(/E-mail da Conta/), "@nenhuma.example");
    await user.click(d.getByRole("button", { name: "Buscar" }));
    expect(await d.findByText("Nenhuma conta usa este e-mail.")).toBeInTheDocument();
  });

  it.each([
    ["ana@exemplo.com", "Esta conta não usa as duas etapas."],
    ["desativada@exemplo.com", "Esta conta está desativada."],
    ["plataforma@exemplo.com", "Esta é a sua conta. Peça a outro Dono da plataforma."],
  ])("CA16: %s não pode, com o motivo e a volta à busca", async (email, text) => {
    const user = userEvent.setup();
    setup();
    await search(user, email);
    const d = within(await dialog());
    expect(await d.findByText(text)).toBeInTheDocument();
    expect(d.queryByRole("button", { name: "Continuar" })).not.toBeInTheDocument();
    await user.click(d.getByRole("button", { name: "Buscar Outra" }));
    expect(d.getByLabelText(/E-mail da Conta/)).toHaveValue("");
  });

  it("CA16: motivo e documento são obrigatórios; cancelar a confirmação volta com o que foi preenchido", async () => {
    const user = userEvent.setup();
    setup();
    await search(user, "duas@exemplo.com");
    const d = within(await dialog());
    await user.click(await d.findByRole("button", { name: "Continuar" }));
    expect(d.getByText("Escolha o motivo.")).toBeInTheDocument();
    expect(d.getByText("Escolha o documento conferido.")).toBeInTheDocument();
    await fill(user);
    await user.click(within(await screen.findByRole("dialog", { name: "Confirme que É Você" })).getByRole("button", { name: "Cancelar" }));
    expect(within(await dialog()).getByLabelText(/^Motivo/)).toHaveValue("DEVICE_LOST");
    expect(within(await dialog()).getByLabelText(/Documento Conferido/)).toHaveValue("CNH");
    expect(sent).toEqual([]);
  });

  it("CA16: número comprido no texto do motivo aparece no campo", async () => {
    const user = userEvent.setup();
    setup();
    await search(user, "duas@exemplo.com");
    const d = within(await dialog());
    await user.selectOptions(await d.findByLabelText(/^Motivo/), "OTHER");
    await user.type(d.getByLabelText(/Descreva o Motivo/), "Doc 123456789");
    await user.selectOptions(d.getByLabelText(/Documento Conferido/), "RG");
    await user.click(d.getByRole("button", { name: "Continuar" }));
    await confirm(user);
    expect(await within(await dialog()).findByText("Não escreva número de documento.")).toBeInTheDocument();
  });

  it("CA16: confirmação vencida volta ao preenchimento com o aviso", async () => {
    const user = userEvent.setup();
    setup("OWNER", [http.post("/api/v1/platform/accounts/:id/two-factor/reset", () => failure(403, "REAUTH_REQUIRED"))]);
    await search(user, "duas@exemplo.com");
    await fill(user);
    await confirm(user);
    expect(await within(await dialog()).findByText("A confirmação venceu. Confirme de novo.")).toBeInTheDocument();
  });

  it("CA16: a conta mudou no meio: busca de novo e mostra a situação atual", async () => {
    const user = userEvent.setup();
    let n = 0;
    setup("OWNER", [
      http.post("/api/v1/platform/accounts/lookup", () => HttpResponse.json({ accountId: "x1", name: "Ana Lima", email: "duas@exemplo.com", status: "ACTIVE", twoFactor: n++ === 0, staffRole: null, links: [] })),
      http.post("/api/v1/platform/accounts/:id/two-factor/reset", () => failure(409, "CONFLICT")),
    ]);
    await search(user, "duas@exemplo.com");
    await fill(user);
    await confirm(user);
    expect(await within(await dialog()).findByText("Esta conta não usa as duas etapas.")).toBeInTheDocument();
  });

  it("CA16: sem permissão e erro com Tentar de Novo, na busca e no desligamento", async () => {
    const user = userEvent.setup();
    let n = 0;
    setup("OWNER", [
      http.post("/api/v1/platform/accounts/lookup", async ({ request }) => (n++ === 0 ? failure(500, "INTERNAL_ERROR") : out(platformAccounts("OWNER", null, (await request.json()) as Record<string, unknown>, null)))),
      http.post("/api/v1/platform/accounts/:id/two-factor/reset", () => failure(500, "INTERNAL_ERROR")),
    ]);
    await search(user, "duas@exemplo.com");
    await user.click(await within(await dialog()).findByRole("button", { name: "Tentar de Novo" }));
    await fill(user);
    await confirm(user);
    // O token já foi usado ou pode ter sido: tentar de novo pede a confirmação outra vez.
    await user.click(await within(await dialog()).findByRole("button", { name: "Tentar de Novo" }));
    expect(await screen.findByRole("dialog", { name: "Confirme que É Você" })).toBeInTheDocument();
  });

  it("CA16: 403 na busca mostra o estado sem permissão", async () => {
    const user = userEvent.setup();
    setup("OWNER", [http.post("/api/v1/platform/accounts/lookup", () => failure(403, "FORBIDDEN"))]);
    await search(user, "duas@exemplo.com");
    expect(await within(await dialog()).findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("CA17: axe a 360 px nos dois temas", async () => {
    window.innerWidth = 360;
    for (const dark of [false, true]) {
      setDevicePrefersDark(dark);
      const user = userEvent.setup();
      const { unmount } = setup();
      await search(user, "duas@exemplo.com");
      await within(await dialog()).findByLabelText(/Documento Conferido/);
      expect(await axeViolations(document.body)).toEqual([]);
      unmount();
    }
  });
});
