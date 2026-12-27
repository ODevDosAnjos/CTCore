import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FileDrop } from "./file-drop";

const png = new File(["x"], "faixa.png", { type: "image/png" });

describe("FileDrop (área de anexo, item 659)", () => {
  it("vazia: escolher ou soltar entregam o arquivo", async () => {
    const onFile = vi.fn();
    render(<FileDrop label="Comprovante" accept="image/png" onFile={onFile} onRemove={vi.fn()} />);
    await userEvent.upload(screen.getByLabelText("Comprovante"), png);
    expect(onFile).toHaveBeenLastCalledWith(png);
    fireEvent.drop(screen.getByTestId("file-drop-zone"), { dataTransfer: { files: [png] } });
    expect(onFile).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Arraste o arquivo aqui ou escolha")).toBeInTheDocument();
  });

  it("com arquivo: prévia da imagem, nome, Trocar e Remover; erro com role alert", async () => {
    const onRemove = vi.fn();
    const { container } = render(<FileDrop label="Comprovante" accept="image/png" fileName="faixa.png" previewUrl="blob:faixa" error="Arquivo inválido." onFile={vi.fn()} onRemove={onRemove} />);
    expect(container.querySelector("img")).toHaveAttribute("src", "blob:faixa");
    expect(screen.getByText("faixa.png")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Trocar" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Remover" }));
    expect(onRemove).toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Arquivo inválido.");
    expect(screen.getByLabelText("Comprovante")).toHaveAttribute("aria-invalid", "true");
  });

  it("PDF sem prévia mostra só o nome", () => {
    const { container } = render(<FileDrop label="Comprovante" accept="application/pdf" fileName="certificado.pdf" onFile={vi.fn()} onRemove={vi.fn()} />);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("certificado.pdf")).toBeInTheDocument();
  });
});
