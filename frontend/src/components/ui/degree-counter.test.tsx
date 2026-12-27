import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { DegreeCounter } from "./degree-counter";

function Harness({ max, start = 0, onValue }: { max: number; start?: number; onValue?: (v: number) => void }) {
  const [v, setV] = useState(start);
  return (
    <DegreeCounter
      label="Grau"
      value={v}
      max={max}
      onChange={(n) => {
        setV(n);
        onValue?.(n);
      }}
    />
  );
}

describe("DegreeCounter (CA5)", () => {
  it("vai de Nenhum ao máximo com os botões desabilitados nos extremos", async () => {
    const user = userEvent.setup();
    render(<Harness max={4} />);
    expect(screen.getByRole("group", { name: "Grau" })).toBeInTheDocument();
    expect(screen.getByText("Nenhum")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Diminuir grau" })).toBeDisabled();
    for (let i = 0; i < 4; i++) await user.click(screen.getByRole("button", { name: "Aumentar grau" }));
    expect(screen.getByText("4º grau")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Aumentar grau" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Diminuir grau" }));
    expect(screen.getByText("3º grau")).toBeInTheDocument();
  });

  it("trocar o máximo limita o valor", () => {
    const onValue = vi.fn();
    const { rerender } = render(<Harness max={4} start={4} onValue={onValue} />);
    rerender(<Harness max={2} start={4} onValue={onValue} />);
    expect(onValue).toHaveBeenLastCalledWith(2);
    expect(screen.getByText("2º grau")).toBeInTheDocument();
  });
});
