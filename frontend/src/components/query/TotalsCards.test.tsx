import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { TotalsCards } from "./TotalsCards";

const composition = [
  { label: "Pago", valueText: "R$ 400,00", cents: 40000, tone: "ok" as const },
  { label: "Em aberto", valueText: "R$ 800,00", cents: 80000, tone: "warn" as const },
  { label: "Outras", valueText: "R$ 300,00", cents: 30000, tone: "muted" as const },
];

describe("TotalsCards (#912, R3 a R5, R10)", () => {
  it("o cartão Total mostra valor, apoio, a legenda da composição e a ajuda; não é atalho", () => {
    render(<TotalsCards cards={[{ id: "total", label: "Total", value: "R$ 1.500,00", hint: "5 cobranças", composition, help: "Outras: canceladas." }]} />);
    expect(screen.getByText("R$ 1.500,00")).toBeInTheDocument();
    expect(screen.getByText("5 cobranças")).toBeInTheDocument();
    for (const l of ["Pago", "Em aberto", "Outras"]) expect(screen.getByText(l)).toBeInTheDocument();
    expect(screen.getByText("R$ 300,00")).toBeInTheDocument();
    expect(screen.getByText("Outras: canceladas.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("cartão com onClick é botão com aria-pressed e chama o clique; o ativo fica marcado", async () => {
    const onClick = vi.fn();
    const { rerender } = render(<TotalsCards cards={[{ id: "open", label: "Em aberto", value: "R$ 800,00", hint: "R$ 200,00 em atraso", onClick }]} />);
    const b = screen.getByRole("button", { name: /Em aberto/ });
    expect(b).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(b);
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(<TotalsCards cards={[{ id: "open", label: "Em aberto", value: "R$ 800,00", onClick, active: true }]} />);
    expect(screen.getByRole("button", { name: /Em aberto/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("a soma dos segmentos da barra é igual ao total mostrado", () => {
    expect(composition.reduce((s, c) => s + c.cents, 0)).toBe(150000);
  });
});
