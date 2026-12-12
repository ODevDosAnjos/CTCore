import { render, screen } from "@testing-library/react";
import { FormFooter } from "./form-footer";

describe("FormFooter", () => {
  it("fica preso embaixo, acima das abas do celular", () => {
    render(<FormFooter><button type="button">Salvar</button></FormFooter>);
    const bar = screen.getByRole("button", { name: "Salvar" }).parentElement!;
    expect(bar.className).toContain("sticky");
    expect(bar.className).toContain("bottom-14");
    expect(bar.className).toContain("md:bottom-0");
  });
});
