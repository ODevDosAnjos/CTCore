import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { ToastProvider } from "@/components/ui/toast";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { PaymentAccountsTab } from "./PaymentAccountsTab";

// A confirmação de senha tem teste próprio; aqui ela só devolve o token.
vi.mock("@/features/auth/ReauthDialog", () => ({
  ReauthDialog: ({ onConfirmed }: { onConfirmed: (t: string) => void }) => <button onClick={() => onConfirmed("tok")}>Confirmar senha</button>,
}));

const login = (email = "ana@exemplo.com") => fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "segredo123" }) });
const show = () => {
  queryClient.clear();
  return render(
    <ToastProvider>
      <MemoryRouter>
        <PaymentAccountsTab />
      </MemoryRouter>
    </ToastProvider>,
  );
};
const connect = async (user: ReturnType<typeof userEvent.setup>, nickname: string) => {
  await user.click(screen.getByRole("button", { name: "Conectar Conta" }));
  const dialog = await screen.findByRole("dialog");
  if (nickname) await user.type(within(dialog).getByLabelText("Apelido da Conta"), nickname);
  await user.click(within(dialog).getByRole("button", { name: "Conectar" }));
};
const card = (name: string) => screen.getByRole("heading", { name }).closest("li")!;

describe("PaymentAccountsTab (RF-PAG-01)", () => {
  it("CA6, CA7: vazio, apelido no campo, primeira conta padrão, repetido recusado e Usar Como Padrão move a marca", async () => {
    await login();
    const user = userEvent.setup();
    show();
    expect(await screen.findByRole("heading", { name: "Nenhuma Conta Conectada" })).toBeInTheDocument();
    await connect(user, "");
    expect(screen.getByText("Informe o apelido da conta.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancelar" }));

    await connect(user, "Matriz");
    expect(await screen.findByRole("heading", { name: "Matriz" })).toBeInTheDocument();
    expect(within(card("Matriz")).getByText("Padrão")).toBeInTheDocument();
    expect(card("Matriz")).toHaveTextContent("Usada por:");

    await connect(user, "matriz");
    expect(await screen.findByText("Já existe uma conta com este apelido.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancelar" }));

    await connect(user, "Filial");
    await screen.findByRole("heading", { name: "Filial" });
    expect(card("Filial")).toHaveTextContent("Nenhuma unidade usa esta conta.");
    await user.click(screen.getByRole("button", { name: "Usar Como Padrão: Filial" }));
    await waitFor(() => expect(within(card("Filial")).getByText("Padrão")).toBeInTheDocument());
    expect(within(card("Matriz")).queryByText("Padrão")).not.toBeInTheDocument();
    expect(card("Filial")).toHaveTextContent("Usada por:");
  });

  it("CA7, CA8: desconectar mostra unidades e pendentes antes da senha; a conta caída só oferece Reconectar", async () => {
    await login();
    const user = userEvent.setup();
    show();
    await screen.findByRole("heading", { name: "Nenhuma Conta Conectada" });
    await connect(user, "Matriz");
    await user.click(await screen.findByRole("button", { name: "Desconectar: Matriz" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Não há pagamento pendente nesta conta.");
    expect(dialog).toHaveTextContent("Unidades afetadas");
    await user.click(within(dialog).getByRole("button", { name: "Sim, Desconectar" }));
    await user.click(await screen.findByRole("button", { name: "Confirmar senha" }));
    expect(await screen.findByRole("button", { name: "Reconectar: Matriz" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Desconectar:|^Usar Como Padrão/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reconectar: Matriz" }));
    expect(await screen.findByRole("button", { name: "Desconectar: Matriz" })).toBeInTheDocument();
  });

  it("CA6: provedor desligado avisa e nada aparece na lista", async () => {
    await login();
    server.use(http.post("/api/v1/payment-accounts", () => HttpResponse.json({ code: "PAYMENT_UNAVAILABLE" }, { status: 503 })));
    const user = userEvent.setup();
    show();
    await screen.findByRole("heading", { name: "Nenhuma Conta Conectada" });
    await connect(user, "Matriz");
    expect(await screen.findByText("A conexão com o provedor de pagamentos está indisponível no momento.")).toBeInTheDocument();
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
    await connect(user, "Matriz");
    await screen.findByRole("heading", { name: "Matriz" });
    expect(await axeViolations(view.container)).toEqual([]);
  });
});
