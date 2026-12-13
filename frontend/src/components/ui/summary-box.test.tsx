import { render, screen } from "@testing-library/react";
import { SummaryBox } from "./summary-box";

it("CA19: itens em lista com seta", () => {
  render(<SummaryBox items={["Cancela a matrícula", "Mantém o histórico"]} />);
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
  expect(screen.getByRole("list").querySelectorAll("svg")).toHaveLength(2);
});

it("CA9: sem itens o bloco continua e mostra a linha de apoio; com itens, o mesmo nó segue na tela", () => {
  const { rerender } = render(<SummaryBox items={[]} label="Resumo" emptyText="Nada ainda" />);
  const box = screen.getByText("Resumo").parentElement;
  expect(screen.getByText("Nada ainda")).toBeInTheDocument();
  rerender(<SummaryBox items={["Muda tudo"]} label="Resumo" emptyText="Nada ainda" />);
  expect(screen.getByText("Resumo").parentElement).toBe(box);
  expect(screen.queryByText("Nada ainda")).toBeNull();
  expect(screen.getByText("Muda tudo")).toBeInTheDocument();
  rerender(<SummaryBox items={[]} />);
  expect(screen.getByText(/O resumo aparece aqui/)).toBeInTheDocument();
});

it("CA1: com rótulo, aparece em caixa alta; sem rótulo, não há rótulo", () => {
  const { rerender } = render(<SummaryBox items={["x"]} label="Resumo" />);
  expect(screen.getByText("Resumo")).toHaveClass("uppercase");
  rerender(<SummaryBox items={["x"]} />);
  expect(screen.queryByText("Resumo")).toBeNull();
});
