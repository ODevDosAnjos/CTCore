import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { ToastProvider } from "@/components/ui/toast";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { UnitPaymentAccountCard, type UnitAccount } from "./UnitPaymentAccountCard";

const account = (id: string, nickname: string, status = "CONNECTED", isDefault = false) => ({ id, nickname, status, statusAt: "2026-12-01T15:00:00Z", connectedBy: null, isDefault, units: [], pendingPayments: 0 });
const list = (...items: unknown[]) => server.use(http.get("/api/v1/payment-accounts", () => HttpResponse.json(items)));
const make = (over: Partial<UnitAccount> = {}): UnitAccount => ({ status: "CONNECTED", choice: "DEFAULT", accountId: "a", name: "Matriz", at: "2026-12-01T15:00:00Z", by: "Ana Souza", assign: vi.fn(async () => {}), ...over });
const show = (value: UnitAccount, coordinator = true) => {
  queryClient.clear();
  return render(
    <ToastProvider>
      <MemoryRouter>
        <UnitPaymentAccountCard account={value} coordinator={coordinator} />
      </MemoryRouter>
    </ToastProvider>,
  );
};

describe("UnitPaymentAccountCard (RN-PAG-01a)", () => {
  it("CA9: o Coordenador escolhe entre a padrão, as outras conectadas e não usar, e salva", async () => {
    list(account("a", "Matriz", "CONNECTED", true), account("b", "Filial"), account("c", "Caída", "DISCONNECTED"));
    const value = make();
    const user = userEvent.setup();
    const view = show(value);
    const select = await screen.findByLabelText("Conta que Recebe");
    expect([...select.querySelectorAll("option")].map((o) => o.textContent)).toEqual(["Conta padrão da organização", "Filial", "Não usar pagamento online"]);
    expect(screen.getByRole("button", { name: "Salvar Conta" })).toBeDisabled();
    await user.selectOptions(select, "b");
    await user.click(screen.getByRole("button", { name: "Salvar Conta" }));
    await waitFor(() => expect(value.assign).toHaveBeenCalledWith("ACCOUNT", "b"));
    await user.selectOptions(select, "NONE");
    await user.click(screen.getByRole("button", { name: "Salvar Conta" }));
    await waitFor(() => expect(value.assign).toHaveBeenCalledWith("NONE"));
    expect(await axeViolations(view.container)).toEqual([]);
  });

  it("CA9: o Administrador vê a conta e a situação em texto, sem controle", () => {
    show(make(), false);
    expect(screen.getByText("Matriz")).toBeInTheDocument();
    expect(screen.getByText("Conectado em 01/12/2026 por Ana Souza.")).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("CA13: conta caída leva o Coordenador à aba da organização; o Administrador fala com o Coordenador", async () => {
    list(account("a", "Matriz", "TOKEN_EXPIRED", true));
    const value = make({ status: "TOKEN_EXPIRED", by: null });
    const first = show(value);
    expect(screen.getByRole("link", { name: "Reconectar" })).toHaveAttribute("href", "/configuracoes/organizacao?aba=recebimento");
    first.unmount();
    show(value, false);
    expect(screen.getByText("Fale com o Coordenador.")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("sem conta nenhuma, aponta para a aba da organização", async () => {
    list();
    show(make({ status: "NOT_CONNECTED", accountId: null, name: null, at: null, by: null }));
    expect(await screen.findByRole("link", { name: "Conectar uma conta em Configurações › Organização" })).toBeInTheDocument();
  });
});
