import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { ToastProvider } from "@/components/ui/toast";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { BlockFunction } from "@/test/BlockFunction";
import { PaymentAccountsTab } from "./PaymentAccountsTab";

// A confirmação de senha tem teste próprio; aqui ela só devolve o token.
vi.mock("@/features/auth/ReauthDialog", () => ({
  ReauthDialog: ({ onConfirmed }: { onConfirmed: (t: string) => void }) => <button onClick={() => onConfirmed("tok")}>Confirmar senha</button>,
}));

const login = (email = "ana@exemplo.com") => fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "segredo123" }) });
const show = (blockOn = true) => {
  queryClient.clear();
  return render(
    <ToastProvider>
      <MemoryRouter>
        <BlockFunction on={blockOn}>
          <PaymentAccountsTab />
        </BlockFunction>
      </MemoryRouter>
    </ToastProvider>,
  );
};
const ask = async (user: ReturnType<typeof userEvent.setup>, button: string, confirm: string) => {
  await user.click(await screen.findByRole("button", { name: button }));
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: confirm }));
};
const connect = (user: ReturnType<typeof userEvent.setup>) => ask(user, "Conectar Conta", "Sim, Conectar");
const online = () => screen.getByRole("switch", { name: "Usar pagamento online" });

describe("PaymentAccountsTab (RF-PAG-01)", () => {
  it("CA6, CA7: vazio, conectar sem apelido e trocar de conta; aparece só a conta em uso", async () => {
    await login();
    const user = userEvent.setup();
    show();
    expect(await screen.findByRole("heading", { name: "Nenhuma Conta Conectada" })).toBeInTheDocument();
    await connect(user);
    expect(await screen.findByRole("heading", { name: "Mercado Pago" })).toBeInTheDocument();
    await ask(user, "Trocar de Conta", "Sim, Trocar");
    expect(await screen.findByRole("heading", { name: "Mercado Pago 2" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Mercado Pago" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Usar Como Padrão" })).not.toBeInTheDocument();
  });

  it("CA7, CA8: desconectar mostra os pendentes antes da senha; a conta caída oferece Reconectar e Trocar", async () => {
    await login();
    const user = userEvent.setup();
    show();
    await connect(user);
    await user.click(await screen.findByRole("button", { name: "Desconectar" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Não há pagamento pendente nesta conta.");
    await user.click(within(dialog).getByRole("button", { name: "Sim, Desconectar" }));
    await user.click(await screen.findByRole("button", { name: "Confirmar senha" }));
    expect(await screen.findByRole("button", { name: "Reconectar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Trocar de Conta" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Desconectar" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reconectar" }));
    expect(await screen.findByRole("button", { name: "Desconectar" })).toBeInTheDocument();
  });

  it("issue 1268: a chave Usar pagamento online confirma antes, vale sem conta e volta", async () => {
    await login();
    const user = userEvent.setup();
    show();
    await screen.findByRole("heading", { name: "Nenhuma Conta Conectada" });
    expect(online()).toBeChecked();
    await user.click(online());
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Não" }));
    expect(online()).toBeChecked();
    await user.click(online());
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Sim, Desligar" }));
    await waitFor(() => expect(online()).not.toBeChecked());
    expect(screen.getByText("Sem pagamento online. O bloqueio por atraso continua valendo.")).toBeInTheDocument();
    await user.click(online());
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Sim, Ligar" }));
    await waitFor(() => expect(online()).toBeChecked());
  });

  it("#1275: sem bloqueio por atraso, desligar o pagamento online não fala em bloqueio", async () => {
    await login();
    const user = userEvent.setup();
    show(false);
    await screen.findByRole("heading", { name: "Nenhuma Conta Conectada" });
    await user.click(online());
    const dialog = await screen.findByRole("dialog");
    expect(dialog).not.toHaveTextContent(/bloque/i);
    await user.click(within(dialog).getByRole("button", { name: "Sim, Desligar" }));
    await waitFor(() => expect(online()).not.toBeChecked());
    expect(screen.getByText("Sem pagamento online.")).toBeInTheDocument();
  });

  it("CA6: provedor desligado avisa e nenhuma conta aparece", async () => {
    await login();
    server.use(http.post("/api/v1/payment-accounts", () => HttpResponse.json({ code: "PAYMENT_UNAVAILABLE" }, { status: 503 })));
    const user = userEvent.setup();
    show();
    await connect(user);
    expect(await screen.findByText("A conexão com o provedor de pagamentos está indisponível no momento.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Nenhuma Conta Conectada" })).toBeInTheDocument();
  });

  it("CA17: sem permissão e erro", async () => {
    server.use(http.get("/api/v1/payment-accounts", () => new HttpResponse(null, { status: 403 })));
    const first = show();
    expect(await screen.findByRole("heading", { name: "Você Não Tem Acesso" })).toBeInTheDocument();
    first.unmount();
    server.use(http.get("/api/v1/payment-accounts", () => new HttpResponse(null, { status: 500 })));
    show();
    expect(await screen.findByRole("button", { name: /Tentar/ }, { timeout: 5000 })).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA17: sem violações no axe a 360 px no tema %s, vazio e com conta", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    await login();
    const user = userEvent.setup();
    const view = show();
    await screen.findByRole("heading", { name: "Nenhuma Conta Conectada" });
    expect(await axeViolations(view.container)).toEqual([]);
    await connect(user);
    await screen.findByRole("heading", { name: "Mercado Pago" });
    expect(await axeViolations(view.container)).toEqual([]);
  });
});
