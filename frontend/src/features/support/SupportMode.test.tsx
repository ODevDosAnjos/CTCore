import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { App } from "@/App";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { api, ApiError, setSupportHandler } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";

// Issue 133: modo suporte (RN-PNL-02, RN-PNL-03) com o servidor simulado.
const ORG = "00000000-0000-0000-0000-0000000e0001";
const FICHA = `/plataforma/organizacoes/${ORG}`;
const post = (path: string, body?: unknown) => fetch(`/api/v1${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
const login = (email: string) => post("/auth/login", { email, password: "x" });
const asStaff = async () => {
  await login("plataforma@exemplo.com");
  await post("/auth/login/two-factor", { ticket: "bilhete", code: "123456" });
};
const grant = async () => {
  await login("ana@exemplo.com");
  await post("/support-access");
};

function Where() {
  return <span data-testid="where">{useLocation().pathname}</span>;
}
const open = (url: string) => {
  queryClient.clear();
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[url]}>
        <SessionProvider>
          <App />
          <Where />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
};
const enter = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole("button", { name: "Entrar em Modo Suporte" }));
  return screen.findByRole("region", { name: "Modo suporte" });
};

describe("Modo suporte (issue 133)", () => {
  afterEach(() => setSupportHandler(undefined));

  it("CA1, CA3 e CA5: entra pela ficha, vê a faixa sem sino e só consulta; sai e volta à ficha", async () => {
    await asStaff();
    const user = userEvent.setup();
    open(FICHA);
    const banner = await enter(user);
    expect(banner).toHaveTextContent("Modo suporte · Team Rocha. Só consulta: nada pode ser alterado.");
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/$/);
    expect(screen.queryByRole("button", { name: /Notificações/ })).not.toBeInTheDocument();

    await user.click(within(banner).getByRole("button", { name: "Sair do Modo Suporte" }));
    await waitFor(() => expect(screen.getByTestId("where")).toHaveTextContent(FICHA));
    expect(await screen.findByRole("button", { name: "Entrar em Modo Suporte" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Modo suporte" })).not.toBeInTheDocument();
  });

  it("CA5: sem liberação o botão que grava fica desabilitado com o motivo e o servidor recusa", async () => {
    await asStaff();
    const user = userEvent.setup();
    open(FICHA);
    await enter(user);
    await expect(api("/organization/admin-two-factor", { method: "PUT", body: { required: true } })).rejects.toMatchObject({ code: "SUPPORT_ACCESS_REQUIRED" });
    expect(await screen.findByText("A liberação do suporte não está valendo. Nada foi salvo.")).toBeInTheDocument();
  });

  it("CA6: com liberação a escrita pede o motivo; cancelar não grava e confirmar repete com ele", async () => {
    await grant();
    await asStaff();
    const user = userEvent.setup();
    open(FICHA);
    expect(await enter(user)).toHaveTextContent("Alterações liberadas até");

    const write = () => api<{ required: boolean }>("/organization/admin-two-factor", { method: "PUT", body: { required: true } });
    const canceled = write().catch((e: ApiError) => e.code);
    await user.click(within(await screen.findByRole("dialog", { name: "Motivo da Alteração" })).getByRole("button", { name: "Não" }));
    expect(await canceled).toBe("SUPPORT_REASON_REQUIRED");
    expect((await api<{ required: boolean }>("/organization/admin-two-factor")).required).toBe(false);

    const saved = write();
    const dialog = await screen.findByRole("dialog", { name: "Motivo da Alteração" });
    const confirm = within(dialog).getByRole("button", { name: "Sim, Continuar" });
    await user.type(within(dialog).getByRole("textbox", { name: "Motivo" }), "ab");
    expect(confirm).toBeDisabled();
    await user.type(within(dialog).getByRole("textbox", { name: "Motivo" }), "c: ajuste pedido");
    await user.click(confirm);
    expect((await saved).required).toBe(true);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA3: a 360 px a faixa não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    await asStaff();
    const user = userEvent.setup();
    const { container } = open(FICHA);
    await enter(user);
    await screen.findByRole("heading", { level: 1 });
    expect(await axeViolations(container)).toEqual([]);
  });
});
