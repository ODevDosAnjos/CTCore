import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";

const PATH = "/api/v1/auth/trusted-computers";
const TITLE = "Computadores Confiáveis";

const post = (url: string, body: unknown) => fetch(`/api/v1${url}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** Entra no servidor simulado (conta com duas etapas passa pelo código) e abre Minha conta, aba Segurança. */
async function open(email = "duas@exemplo.com", trustComputer = false) {
  const first = (await (await post("/auth/login", { email, password: "segredo123" })).json()) as { ticket?: string };
  if (first.ticket) await post("/auth/login/two-factor", { ticket: first.ticket, code: "123456", trustComputer });
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/conta?aba=seguranca"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const section = async () => within(await screen.findByRole("region", { name: TITLE }));

const computer = (over: object) => ({
  id: "00000000-0000-0000-0000-0000000000c1",
  device: "Firefox em Linux",
  createdAt: "2026-10-16T12:00:00Z",
  expiresAt: "2026-10-23T12:00:00Z",
  lastUsedAt: null,
  current: false,
  ...over,
});

describe("computadores confiáveis em Minha conta (issue 1285, RN-ACE-31)", () => {
  it("mostra carregando e, sem nenhum, explica como confiar", async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    server.use(
      http.get(PATH, async () => {
        await gate;
        return HttpResponse.json([]);
      }),
    );
    await open();
    const card = await section();
    expect(card.getByRole("status")).toHaveTextContent("Carregando…");
    release();
    expect(await card.findByText("Nenhum computador confiável. Para confiar, marque a caixa na tela do código ao entrar.")).toBeInTheDocument();
  });

  it("erro com Tentar de Novo, que busca outra vez", async () => {
    server.use(http.get(PATH, () => HttpResponse.json({ code: "INTERNAL_ERROR", message: "m", changed: false, fields: [], traceId: "t" }, { status: 500 })));
    const user = userEvent.setup();
    await open();
    const card = await section();
    const retry = await card.findByRole("button", { name: "Tentar de Novo" });
    server.resetHandlers();
    await user.click(retry);
    expect(await card.findByText(/Nenhum computador confiável/)).toBeInTheDocument();
  });

  it("cada linha traz o aparelho, o prazo, o último uso e o selo deste computador", async () => {
    server.use(http.get(PATH, () => HttpResponse.json([computer({ device: "Chrome em Windows", current: true }), computer({ id: "00000000-0000-0000-0000-0000000000c2", lastUsedAt: "2026-10-17T12:00:00Z" })])));
    await open();
    const card = await section();
    const rows = await card.findAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByText("Chrome em Windows")).toBeInTheDocument();
    expect(within(rows[0]).getByText("Este Computador")).toBeInTheDocument();
    expect(within(rows[0]).getByText("Confiável até 23/10/2026")).toBeInTheDocument();
    expect(within(rows[0]).getByText("Ainda não usado")).toBeInTheDocument();
    expect(within(rows[1]).queryByText("Este Computador")).toBeNull();
    expect(within(rows[1]).getByText(/Último Uso/)).toBeInTheDocument();
  });

  it("Deixar de Confiar tira o computador sem perguntar, avisa e atualiza a lista", async () => {
    const user = userEvent.setup();
    await open("duas@exemplo.com", true);
    const card = await section();
    await user.click(await card.findByRole("button", { name: "Deixar de confiar em Chrome em Windows" }));
    expect(await screen.findByText("Este computador vai pedir o código no próximo login.")).toBeInTheDocument();
    expect(await card.findByText(/Nenhum computador confiável/)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("encerrar as outras sessões avisa que os computadores voltam a pedir o código, e a lista esvazia", async () => {
    const user = userEvent.setup();
    await open("duas@exemplo.com", true);
    const card = await section();
    await card.findByRole("button", { name: "Deixar de confiar em Chrome em Windows" });
    await user.click(await screen.findByRole("button", { name: "Encerrar Todas as Outras" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Todos os outros aparelhos vão precisar entrar de novo. Esta sessão continua, e os computadores confiáveis voltam a pedir o código.")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Sim, encerrar as outras" }));
    await waitFor(() => expect(card.getByText(/Nenhum computador confiável/)).toBeInTheDocument());
  });

  it.each([
    ["sem as duas etapas", "ana@exemplo.com"],
    ["na equipe da plataforma", "plataforma@exemplo.com"],
  ])("o cartão não aparece %s", async (_caso, email) => {
    await open(email);
    expect(await screen.findByRole("heading", { name: "Sessões Ativas" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: TITLE })).toBeNull();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("axe a 360 px no tema %s, com um computador na lista", async (_tema, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const { container } = await open("duas@exemplo.com", true);
    const card = await section();
    await card.findByRole("button", { name: "Deixar de confiar em Chrome em Windows" });
    expect(await axeViolations(container)).toEqual([]);
  });
});
