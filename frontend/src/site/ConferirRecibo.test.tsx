import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { ConferirRecibo } from "./ConferirRecibo";
import reciboInline from "./recibo.inline.js?raw";

// CA12: o campo do código leva a /recibo/<código>; vazio ou fora do formato mostra o erro na própria página.
function montar() {
  const { container } = render(<ConferirRecibo />);
  const assign = vi.fn();
  // o script do site roda no navegador com `location` global; aqui recebe um `location` de teste
  new Function("location", reciboInline)({ assign });
  return { assign, container };
}

describe("Conferir recibo (CA12)", () => {
  it("o código válido leva a /recibo/<código>", async () => {
    const { assign } = montar();
    await userEvent.type(screen.getByLabelText("Código do recibo"), " 7kq2-m9xd ");
    await userEvent.click(screen.getByRole("button", { name: "Conferir" }));
    expect(assign).toHaveBeenCalledWith("/recibo/7KQ2-M9XD");
  });

  it("campo vazio mostra o erro e não navega", async () => {
    const { assign } = montar();
    await userEvent.click(screen.getByRole("button", { name: "Conferir" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Informe o código do recibo");
    expect(assign).not.toHaveBeenCalled();
  });

  it("código fora do formato mostra o erro e não navega", async () => {
    const { assign } = montar();
    await userEvent.type(screen.getByLabelText("Código do recibo"), "12");
    await userEvent.click(screen.getByRole("button", { name: "Conferir" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Código fora do formato");
    expect(screen.getByLabelText("Código do recibo")).toHaveAttribute("aria-invalid", "true");
    expect(assign).not.toHaveBeenCalled();
  });

  it("o formulário não tem texto fixo no script: o erro vem do HTML", () => {
    expect(renderToStaticMarkup(<ConferirRecibo />)).toContain('data-vazio="Informe o código do recibo"');
    expect(reciboInline).not.toContain("Informe");
  });
});
