import { render as rtlRender, screen } from "@testing-library/react";
import { Breadcrumb } from "./Breadcrumb";
import { MemoryRouter } from "react-router";

const render = (ui: React.ReactElement) => rtlRender(ui, { wrapper: MemoryRouter });

const groups = [
  { id: "home", label: "Início", items: [{ id: "home", label: "Início", href: "/" }] },
  { id: "people", label: "Pessoas", items: [{ id: "students", label: "Alunos", href: "/alunos" }] },
];

describe("Breadcrumb", () => {
  it("CA6: Grupo › Tela com o último em aria-current", () => {
    render(<Breadcrumb groups={groups} activeId="students" />);
    expect(screen.getByText("Pessoas")).toBeInTheDocument();
    expect(screen.getByText("Alunos")).toHaveAttribute("aria-current", "page");
  });
  it("CA1: com trail, o item vira link e o último nível é o atual", () => {
    render(<Breadcrumb groups={groups} activeId="students" trail={[{ label: "Nova matrícula" }]} />);
    expect(screen.getByRole("link", { name: "Alunos" })).toHaveAttribute("href", "/alunos");
    expect(screen.getByText("Nova matrícula")).toHaveAttribute("aria-current", "page");
    expect(screen.getByText("Pessoas")).toBeInTheDocument();
  });
  it("CA1 (issue 788): trechos com link e o item levando à lista com a consulta", () => {
    render(<Breadcrumb groups={groups} activeId="students" list={{ pathname: "/alunos", search: "?pagina=2&q=ana" }} trail={[{ label: "Ana", to: "/alunos/1" }, { label: "Editar dados pessoais" }]} />);
    expect(screen.getByRole("link", { name: "Alunos" })).toHaveAttribute("href", "/alunos?pagina=2&q=ana");
    expect(screen.getByRole("link", { name: "Ana" })).toHaveAttribute("href", "/alunos/1");
    expect(screen.getByText("Editar dados pessoais")).toHaveAttribute("aria-current", "page");
  });
  it("só o Início não repete o grupo; rota fora do menu não mostra trilha", () => {
    const { rerender } = render(<Breadcrumb groups={groups} activeId="home" />);
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    rerender(<Breadcrumb groups={groups} activeId="account" />);
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });
});
