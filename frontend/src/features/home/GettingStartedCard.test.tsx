import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { axeViolations } from "@/test/axe";
import { GettingStartedList, type GettingStartedStep } from "./GettingStartedCard";

// RF-CAD-05: a lista dos primeiros passos, com e sem atalhos.
const UNIT = "00000000-0000-0000-0000-000000000021";
const steps: GettingStartedStep[] = [
  { id: "UNIT_DATA", done: false, unitId: UNIT },
  { id: "LOGO", done: true, unitId: null },
  { id: "PIX_KEY", done: false, unitId: UNIT },
  { id: "STUDENTS", done: false, unitId: UNIT },
];

const show = (links: boolean) =>
  render(
    <MemoryRouter>
      <GettingStartedList title="Primeiros passos" steps={steps} links={links} />
    </MemoryRouter>,
  );

describe("GettingStartedList (RF-CAD-05)", () => {
  it("mostra x de y, o atalho de cada pendente e nenhum no feito", async () => {
    const { container } = show(true);
    const card = screen.getByRole("region", { name: "Primeiros passos" });
    expect(within(card).getByText("1 de 4")).toBeInTheDocument();
    expect(within(card).getAllByRole("link").map((l) => [l.textContent, l.getAttribute("href")])).toEqual([
      ["Completar dados", `/configuracoes/unidades/${UNIT}?aba=data`],
      ["Informar chave Pix", `/configuracoes/unidades/${UNIT}?aba=payments`],
      ["Cadastrar alunos", "/alunos/nova-matricula"],
    ]);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("sem atalhos, marca os pendentes (painel)", () => {
    show(false);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getAllByText("Pendente")).toHaveLength(3);
  });
});
