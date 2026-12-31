import { render, screen } from "@testing-library/react";
import { ModalitiesBelt } from "./ModalitiesBelt";
import type { StudentRowModality } from "./types";

const row = (n: number, name: string, level: StudentRowModality["level"]): StudentRowModality => ({
  id: `m${n}`,
  blocked: false,
  unit: { id: "u", name: "Centro" },
  modality: { id: `md${n}`, name },
  primaryClass: { id: `c${n}`, name: "Turma" },
  level,
});
const azul = { id: "l1", name: "Azul", color: "#0000CD", secondaryColor: null, degree: 2 };

describe("ModalitiesBelt (issue 899)", () => {
  it("CA2: com faixa mostra o nome, a faixa e 'Azul · 2 graus'; com grau 0 só o nome do nível", () => {
    const { rerender } = render(<ModalitiesBelt modalities={[row(1, "Jiu-Jitsu", azul)]} />);
    expect(screen.getByText("Jiu-Jitsu")).toBeInTheDocument();
    expect(screen.getByText("Azul · 2 graus")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Faixa Azul, 2 grau(s)" })).toBeInTheDocument();
    rerender(<ModalitiesBelt modalities={[row(1, "Jiu-Jitsu", { ...azul, degree: 0 })]} />);
    expect(screen.getByText("Azul")).toBeInTheDocument();
    rerender(<ModalitiesBelt modalities={[row(1, "Jiu-Jitsu", { ...azul, degree: 1 })]} />);
    expect(screen.getByText("Azul · 1 grau")).toBeInTheDocument();
  });

  it("CA2: nível nulo mostra 'Sem graduação'; sem modalidade, o traço", () => {
    const { rerender, container } = render(<ModalitiesBelt modalities={[row(1, "Judô", null)]} />);
    expect(screen.getByText("Sem graduação")).toBeInTheDocument();
    rerender(<ModalitiesBelt modalities={[]} />);
    expect(container).toHaveTextContent("—");
  });

  it("CA1: 1 e 2 modalidades aparecem inteiras; com 3 vêm 2 e '+1 modalidade'; com 4, '+2 modalidades'", () => {
    const list = [row(1, "Jiu-Jitsu", azul), row(2, "Judô", null), row(3, "Muay Thai", null), row(4, "Boxe", null)];
    const { rerender } = render(<ModalitiesBelt modalities={list.slice(0, 1)} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    rerender(<ModalitiesBelt modalities={list.slice(0, 2)} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.queryByText(/^\+/)).toBeNull();
    rerender(<ModalitiesBelt modalities={list.slice(0, 3)} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByText("+1 modalidade")).toBeInTheDocument();
    expect(screen.queryByText("Muay Thai")).toBeNull();
    rerender(<ModalitiesBelt modalities={list} />);
    expect(screen.getByText("+2 modalidades")).toBeInTheDocument();
  });

  it("RN-INA-13: a pausada leva o selo Pausada, não o de Bloqueada", () => {
    render(<ModalitiesBelt modalities={[{ ...row(1, "Judô", null), paused: true }]} />);
    expect(screen.getByText("Pausada")).toBeInTheDocument();
    expect(screen.queryByText("Bloqueada")).not.toBeInTheDocument();
  });
});
