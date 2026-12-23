import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { SessionProvider, useSession } from "@/features/auth/SessionProvider";
import { ToastProvider } from "@/components/ui/toast";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { DeleteAccountCard } from "./DeleteAccountCard";

// RF-LGP-02 (issue 118): cartão e janela do pedido de exclusão, com os quatro estados.
const URL = "/api/v1/portal/account-deletion";
const org = (over: Record<string, unknown> = {}) => ({ organizationId: "o1", name: "Academia Leão", activeModalities: true, openDebtCents: 50000, request: null, ...over });
const sessionBody = (twoFactorEnabled: boolean) => ({
  account: { id: "a", email: "x@x.com", name: "X", passwordChangedAt: null },
  links: [{ id: "l1", organizationId: "o1", organizationName: "Academia Leão", role: "STUDENT", unitIds: [], unitNames: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: twoFactorEnabled, required: false },
});

// Como o RequireSession no app: o cartão só monta com a sessão pronta; antes disso a consulta recomeça quando o vínculo chega (issue 978).
function Ready({ children }: { children: ReactNode }) {
  return useSession().state.status === "ready" ? children : null;
}

async function setup(preview: () => Response | Promise<Response>, twoFactor = false) {
  queryClient.clear();
  await fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "a@b.c", password: "x" }) });
  server.use(http.get("/api/v1/auth/session", () => HttpResponse.json(sessionBody(twoFactor))), http.get(URL, preview));
  render(
    <ThemeProvider>
      <MemoryRouter>
        <SessionProvider>
          <Ready>
            <ToastProvider>
              <DeleteAccountCard />
            </ToastProvider>
          </Ready>
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
  await screen.findByRole("heading", { name: "Excluir Minha Conta" });
}
const ok = (...orgs: unknown[]) => () => HttpResponse.json({ organizations: orgs });
const openDialog = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole("button", { name: "Excluir Minha Conta" }));
  return screen.findByRole("dialog", { name: "Excluir Minha Conta" });
};

describe("DeleteAccountCard: estados (RNF-25)", () => {
  it("carregando, depois o texto e o botão", async () => {
    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    await setup(async () => {
      await gate;
      return HttpResponse.json({ organizations: [org()] });
    });
    expect(screen.getByRole("status")).toHaveTextContent("Carregando Suas Academias…");
    release();
    expect(await screen.findByRole("button", { name: "Excluir Minha Conta" })).toBeInTheDocument();
  });

  it("vazio: sem academia ligada, sem botão", async () => {
    await setup(ok());
    expect(await screen.findByText("Nenhuma Academia Ligada")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Excluir Minha Conta" })).not.toBeInTheDocument();
  });

  it("erro: tentar de novo busca outra vez", async () => {
    let down = true;
    await setup(() => (down ? new HttpResponse(null, { status: 500 }) : HttpResponse.json({ organizations: [org()] })));
    const retry = await screen.findByRole("button", { name: /Tentar de Novo/i });
    down = false;
    await userEvent.setup().click(retry);
    expect(await screen.findByRole("button", { name: "Excluir Minha Conta" })).toBeInTheDocument();
  });

  it("sem permissão: 403", async () => {
    await setup(() => new HttpResponse(null, { status: 403 }));
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Excluir Minha Conta" })).not.toBeInTheDocument();
  });

  it("com pedido aberto em todas as academias mostra o prazo e esconde o botão", async () => {
    await setup(ok(org({ request: { requestedAt: "2026-12-01T12:00:00Z", dueAt: "2026-12-16T12:00:00Z" } })));
    expect(await screen.findByText(/Pedido enviado em 01\/12\/2026\. Prazo da academia: 16\/12\/2026\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Excluir Minha Conta" })).not.toBeInTheDocument();
  });
});

describe("DeleteAccountDialog (CA5, CA6, CA11, CA12)", () => {
  it("lista cada academia com a situação e só envia com a palavra EXCLUIR e a senha", async () => {
    const posts: unknown[] = [];
    await setup(ok(org(), org({ organizationId: "o2", name: "Academia Norte", activeModalities: false, openDebtCents: 0 })));
    server.use(http.post(URL, async ({ request }) => (posts.push(await request.json()), HttpResponse.json({ requests: [] }, { status: 201 }))));
    const user = userEvent.setup();
    const dialog = await openDialog(user);
    expect(within(dialog).getByText(/Você ainda tem modalidades ativas e R\$\s500,00 em aberto/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Nada pendente/)).toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/Código/)).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Pedir Exclusão" }));
    expect(await within(dialog).findByText("Digite EXCLUIR para confirmar.")).toBeInTheDocument();
    expect(within(dialog).getByText("Informe a sua senha.")).toBeInTheDocument();
    expect(posts).toHaveLength(0);

    await user.type(within(dialog).getByLabelText("Digite EXCLUIR"), "EXCLUIR");
    await user.type(within(dialog).getByLabelText("Sua senha"), "Abcdefg1");
    await user.click(within(dialog).getByRole("button", { name: "Pedir Exclusão" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(posts).toEqual([{ confirmation: "EXCLUIR", password: "Abcdefg1" }]);
    expect(await screen.findByText(/Cada academia tem até 15 dias/)).toBeInTheDocument();
  });

  it("com duas etapas ligadas pede o código e o envia", async () => {
    const posts: unknown[] = [];
    await setup(ok(org()), true);
    server.use(http.post(URL, async ({ request }) => (posts.push(await request.json()), HttpResponse.json({ requests: [] }, { status: 201 }))));
    const user = userEvent.setup();
    const dialog = await openDialog(user);
    await user.type(within(dialog).getByLabelText("Digite EXCLUIR"), "EXCLUIR");
    await user.type(within(dialog).getByLabelText("Sua senha"), "Abcdefg1");
    await user.click(within(dialog).getByRole("button", { name: "Pedir Exclusão" }));
    expect(await within(dialog).findByText("Código incorreto.")).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText("Código do App ou de Reserva"), "123456");
    await user.click(within(dialog).getByRole("button", { name: "Pedir Exclusão" }));
    await waitFor(() => expect(posts).toEqual([{ confirmation: "EXCLUIR", password: "Abcdefg1", code: "123456" }]));
  });

  it.each([
    ["INVALID_CREDENTIALS", 401, "Senha incorreta."],
    ["INVALID_TWO_FACTOR_CODE", 401, "Código incorreto."],
    ["TOO_MANY_REQUESTS", 429, "Muitas tentativas. Tente de novo mais tarde."],
  ])("erro %s mostra a mensagem na janela e mantém os dados", async (code, status, text) => {
    await setup(ok(org()), code === "INVALID_TWO_FACTOR_CODE");
    server.use(http.post(URL, () => HttpResponse.json({ code }, { status })));
    const user = userEvent.setup();
    const dialog = await openDialog(user);
    await user.type(within(dialog).getByLabelText("Digite EXCLUIR"), "EXCLUIR");
    await user.type(within(dialog).getByLabelText("Sua senha"), "Abcdefg1");
    if (code === "INVALID_TWO_FACTOR_CODE") await user.type(within(dialog).getByLabelText("Código do App ou de Reserva"), "123456");
    await user.click(within(dialog).getByRole("button", { name: "Pedir Exclusão" }));
    expect(await within(dialog).findByText(text)).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Digite EXCLUIR")).toHaveValue("EXCLUIR");
  });

  it("409 fecha a janela e relê as academias", async () => {
    await setup(ok(org()));
    server.use(http.post(URL, () => HttpResponse.json({ code: "REQUEST_ALREADY_OPEN" }, { status: 409 })));
    const user = userEvent.setup();
    const dialog = await openDialog(user);
    await user.type(within(dialog).getByLabelText("Digite EXCLUIR"), "EXCLUIR");
    await user.type(within(dialog).getByLabelText("Sua senha"), "Abcdefg1");
    await user.click(within(dialog).getByRole("button", { name: "Pedir Exclusão" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await screen.findByText(/Já existe um pedido de exclusão aberto/)).toBeInTheDocument();
  });

  it("erro 500 mostra o estado de erro com nova tentativa; 403 mostra sem permissão", async () => {
    await setup(ok(org()));
    let status = 500;
    server.use(http.post(URL, () => new HttpResponse(null, { status })));
    const user = userEvent.setup();
    const dialog = await openDialog(user);
    await user.type(within(dialog).getByLabelText("Digite EXCLUIR"), "EXCLUIR");
    await user.type(within(dialog).getByLabelText("Sua senha"), "Abcdefg1");
    await user.click(within(dialog).getByRole("button", { name: "Pedir Exclusão" }));
    status = 403;
    await user.click(await within(dialog).findByRole("button", { name: /Tentar de Novo/i }));
    expect(await within(dialog).findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it.each([false, true])("janela sem violações no axe (escuro: %s)", async (dark) => {
    setDevicePrefersDark(dark);
    await setup(ok(org()), true);
    const dialog = await openDialog(userEvent.setup());
    expect(dialog).toBeInTheDocument();
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
