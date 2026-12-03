import { render, screen } from "@testing-library/react";
import { axeViolations } from "@/test/axe";
import { RecordGraduations } from "./RecordGraduations";

describe("aba Graduações (CA6, D4)", () => {
  it("mostra só o texto do canvas, sem Registrar graduação", async () => {
    const { container } = render(<RecordGraduations />);
    expect(screen.getByText(/Registros nunca são apagados/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Registrar graduação" })).toBeNull();
    expect(await axeViolations(container)).toEqual([]);
  });
});
