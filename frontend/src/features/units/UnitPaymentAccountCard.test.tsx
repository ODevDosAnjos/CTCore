import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { axeViolations } from "@/test/axe";
import { UnitPaymentAccountCard, type UnitAccount } from "./UnitPaymentAccountCard";

const make = (over: Partial<UnitAccount> = {}): UnitAccount => ({ status: "CONNECTED", name: "Matriz", at: "2026-12-01T15:00:00Z", by: "Ana Souza", ...over });
const show = (value: UnitAccount, coordinator = true) =>
  render(
    <MemoryRouter>
      <UnitPaymentAccountCard account={value} coordinator={coordinator} />
    </MemoryRouter>,
  );

const tab = "/configuracoes/organizacao?aba=recebimento";

describe("UnitPaymentAccountCard (RN-PAG-01a)", () => {
  it("CA9 (issue 1268): o Coordenador vê a conta e a situação, sem escolha, com o caminho para mudar", async () => {
    const view = show(make());
    expect(screen.getByText("Matriz")).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Configurar em Organização › Recebimento" })).toHaveAttribute("href", tab);
    expect(await axeViolations(view.container)).toEqual([]);
  });

  it("CA9: o Administrador vê a conta e a situação em texto, sem controle", () => {
    show(make(), false);
    expect(screen.getByText("Matriz")).toBeInTheDocument();
    expect(screen.getByText("Conectado em 01/12/2026 por Ana Souza.")).toBeInTheDocument();
    expect(screen.getByText("Só o Coordenador muda a conta.")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("CA13: conta caída leva o Coordenador à aba da organização; o Administrador fala com o Coordenador", () => {
    const value = make({ status: "TOKEN_EXPIRED", by: null });
    const first = show(value);
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Reconectar" })).toHaveAttribute("href", tab);
    first.unmount();
    show(value, false);
    expect(screen.getByText("Fale com o Coordenador.")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("sem conta nenhuma ou sem pagamento online, aponta para a aba da organização", () => {
    const first = show(make({ status: "NOT_CONNECTED", name: null, at: null, by: null }));
    expect(screen.getByRole("link", { name: "Configurar em Organização › Recebimento" })).toHaveAttribute("href", tab);
    first.unmount();
    show(make({ status: "NOT_USED", name: null, at: null, by: null }));
    expect(screen.getByText("Sem pagamento online")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Configurar em Organização › Recebimento" })).toHaveAttribute("href", tab);
  });
});
