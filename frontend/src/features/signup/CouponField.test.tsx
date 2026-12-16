import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { CouponField } from "./CouponField";

function Harness({ document = "" }: { document?: string }) {
  const [v, setV] = useState("");
  return <CouponField value={v} onChange={setV} document={document} />;
}

describe("CouponField (RN-CAD-08)", () => {
  it("CA9: cupom válido mostra tipo, valor e ciclos, sem diferenciar maiúsculas", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByLabelText(/^Cupom/), "bemvindo10");
    expect(await screen.findByText(/Cupom válido: 10% de desconto\. Vale para as 3 primeiras cobranças\./)).toBeInTheDocument();
  });

  it("CA9: cupom de valor fixo mostra o valor em reais", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByLabelText(/^Cupom/), "FIXO");
    expect(await screen.findByText(/Cupom válido: R\$\s?50,00 de desconto\. Vale para a primeira cobrança\./)).toBeInTheDocument();
  });

  it.each([
    ["INATIVO", "Este cupom não está mais ativo."],
    ["VENCIDO", "Este cupom venceu."],
    ["ESGOTADO", "Este cupom atingiu o limite de usos."],
    ["USADO", "Este titular já usou este cupom."],
    ["NADA", "Cupom não encontrado."],
  ])("CA10: %s mostra o motivo em texto", async (code, text) => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByLabelText(/^Cupom/), code);
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it("campo vazio não confere nada e mostra só a dica", () => {
    render(<Harness />);
    expect(screen.getByText("Pode enviar sem cupom: é só apagar o campo.")).toBeInTheDocument();
  });
});
