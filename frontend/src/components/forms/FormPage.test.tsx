import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FormBlock, FormPage, OptionalBlock } from "./FormPage";

function Three({ a, b }: { a: boolean; b: boolean }) {
  return (
    <FormPage footer={<button type="button">Salvar</button>}>
      <FormBlock open>
        <p>um</p>
      </FormBlock>
      <FormBlock open={a}>
        <p>dois</p>
      </FormBlock>
      <FormBlock open={a && b}>
        <p>três</p>
      </FormBlock>
    </FormPage>
  );
}

describe("FormPage (CA1)", () => {
  it("cada bloco só aparece quando o anterior está válido, e o já mostrado não some", () => {
    const { rerender } = render(<Three a={false} b={false} />);
    expect(screen.getByText("um")).toBeInTheDocument();
    expect(screen.queryByText("dois")).not.toBeInTheDocument();
    rerender(<Three a b={false} />);
    expect(screen.getByText("dois")).toBeInTheDocument();
    expect(screen.queryByText("três")).not.toBeInTheDocument();
    rerender(<Three a b />);
    expect(screen.getByText("três")).toBeInTheDocument();
    rerender(<Three a={false} b />);
    expect(screen.getByText("dois")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Salvar" })).toBeInTheDocument();
  });
});

describe("OptionalBlock (CA3)", () => {
  it("começa recolhido, abre ao clicar e o botão some", async () => {
    render(
      <OptionalBlock label="Adicionar Endereço">
        <p>campos</p>
      </OptionalBlock>,
    );
    expect(screen.queryByText("campos")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Adicionar Endereço" }));
    expect(screen.getByText("campos")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Adicionar Endereço" })).not.toBeInTheDocument();
  });
  it("com dado já preenchido abre aberto", () => {
    render(
      <OptionalBlock label="Adicionar Endereço" defaultOpen>
        <p>campos</p>
      </OptionalBlock>,
    );
    expect(screen.getByText("campos")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Adicionar Endereço" })).not.toBeInTheDocument();
  });
});
