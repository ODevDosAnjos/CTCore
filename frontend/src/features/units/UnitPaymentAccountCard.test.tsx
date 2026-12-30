import { render, screen } from "@testing-library/react";
import { axeViolations } from "@/test/axe";
import { UnitPaymentAccountCard, type UnitAccount } from "./UnitPaymentAccountCard";

const make = (over: Partial<UnitAccount> = {}): UnitAccount => ({ status: "CONNECTED", name: "Matriz", at: "2026-12-01T15:00:00Z", by: "Ana Souza", ...over });
const show = (value: UnitAccount) => render(<UnitPaymentAccountCard account={value} />);

describe("UnitPaymentAccountCard (RN-PAG-01a)", () => {
  it("CA9: mostra a conta e a situação em texto, sem controle nem link", async () => {
    const view = show(make());
    expect(screen.getByText("Matriz")).toBeInTheDocument();
    expect(screen.getByText("Conectado em 01/12/2026 por Ana Souza.")).toBeInTheDocument();
    expect(screen.getByText("Só o Coordenador muda a conta.")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(await axeViolations(view.container)).toEqual([]);
  });

  it("CA13: conta caída manda falar com o Coordenador", () => {
    show(make({ status: "TOKEN_EXPIRED", by: null }));
    expect(screen.getByText("Fale com o Coordenador.")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("sem pagamento online, diz isso", () => {
    show(make({ status: "NOT_USED", name: null, at: null, by: null }));
    expect(screen.getByText("Sem pagamento online")).toBeInTheDocument();
  });
});
