import { render, screen, within } from "@testing-library/react";
import { axeViolations } from "@/test/axe";
import { ReportChart } from "./ReportChart";

// Issue 163 (RN-REL-03, RN-REL-04, RN-REL-05): gráfico e tabela dos mesmos dados.
const categories = [
  { key: "2026-09", label: "set/2026" },
  { key: "2026-10", label: "out/2026", inProgress: true },
];
const two = [
  { name: "Centro", values: [100, 33] },
  { name: "Zona Sul", values: [50, 34] },
];

describe("ReportChart", () => {
  it("CA5, CA6 e CA8: cada valor está na tabela, o mês em andamento é marcado e o total é a soma das unidades", async () => {
    const { container } = render(<ReportChart title="Recebido" categories={categories} series={two} format={String} total />);
    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("row").map((r) => [...r.children].map((c) => c.textContent))).toEqual([
      ["Mês", "Centro", "Zona Sul", "Total"],
      ["set/2026", "100", "50", "150"],
      ["out/2026*", "33", "34", "67"],
    ]);
    expect(screen.getByText("* mês em andamento, ainda não fechado")).toBeInTheDocument();
    // Séries distintas pelo desenho, com o nome na legenda; altura proporcional ao maior valor.
    const bars = [...container.querySelectorAll<HTMLElement>('[data-category="2026-09"] [data-bar]')];
    expect(bars.map((b) => b.style.height)).toEqual(["100%", "50%"]);
    expect(bars[0].className).not.toBe(bars[1].className);
    expect(screen.getAllByRole("listitem").map((l) => l.textContent)).toEqual(["Centro", "Zona Sul"]);
    // Os dois blocos rolam e recebem foco pelo teclado.
    for (const name of ["Gráfico: Recebido", "Tabela: Recebido"]) expect(screen.getByRole("group", { name })).toHaveAttribute("tabindex", "0");
    expect(await axeViolations(container)).toEqual([]);
  });

  it("CA5: sem mês em andamento não há legenda, e uma série não ganha total", () => {
    render(<ReportChart title="Alunos" categories={[categories[0]]} series={[two[0]]} format={String} total />);
    expect(screen.queryByText(/mês em andamento/)).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Total" })).not.toBeInTheDocument();
  });
});
