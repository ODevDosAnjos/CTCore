import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { SegmentedChoice } from "./segmented-choice";

const onChange = vi.fn();
function Harness() {
  const [v, setV] = useState("keep");
  return (
    <SegmentedChoice
      label="Cobrança de março"
      value={v}
      onChange={(x) => {
        onChange(x);
        setV(x);
      }}
      options={[{ value: "keep", label: "Manter" }, { value: "cancel", label: "Cancelar" }]}
    />
  );
}

describe("SegmentedChoice (CA4)", () => {
  it("clique e setas trocam a opção; alvo de 44 px", async () => {
    render(<Harness />);
    expect(screen.getByRole("radiogroup", { name: "Cobrança de março" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Manter" })).toBeChecked();
    await userEvent.click(screen.getByText("Cancelar"));
    expect(onChange).toHaveBeenLastCalledWith("cancel");
    expect(screen.getByRole("radio", { name: "Cancelar" })).toBeChecked();
    await userEvent.keyboard("{ArrowLeft}");
    expect(screen.getByRole("radio", { name: "Manter" })).toBeChecked();
    for (const r of screen.getAllByRole("radio")) expect(r.closest("label")).toHaveClass("min-h-11");
  });

  it("817: soft troca o fundo e a borda e baixa as opções; o padrão não muda", () => {
    render(<SegmentedChoice label="Turmas" variant="soft" value="a" onChange={() => {}} className="max-sm:w-full" options={[{ value: "a", label: "Minhas" }, { value: "b", label: "Todas" }]} />);
    const group = screen.getByRole("radiogroup", { name: "Turmas" });
    expect(group).toHaveClass("gap-0.5", "rounded-lg", "border-0", "bg-surface-soft", "p-[3px]", "max-sm:w-full");
    expect(group).not.toHaveClass("rounded-md", "bg-card", "p-0.5");
    for (const r of screen.getAllByRole("radio")) {
      const option = r.closest("label");
      // o texto continua em text-sm (13 px e a altura de linha dele)
      expect(option).toHaveClass("min-h-8", "rounded-md", "px-3", "text-sm");
      expect(option).not.toHaveClass("min-h-11", "rounded-sm", "px-4");
    }
  });
});
