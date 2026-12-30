import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { AgeRangeConfirm } from "./AgeRangeConfirm";
import { ageWarnings, pendingAge, type AgeConfirmation } from "./ageRange";

const teen = { id: "j", name: "Judô Juvenil", ageRange: { name: "Juvenil", minAge: 13, maxAge: 17 } };
const adult = { id: "a", name: "Judô Adulto", ageRange: { name: "Adulto", minAge: 18, maxAge: null } };
const baby = { id: "b", name: "Judô Baby", ageRange: { name: "Baby", minAge: 2, maxAge: 3 } };
const free = { id: "f", name: "Judô Livre", ageRange: null };
const CLASSES = [teen, adult, baby, free];
const ACCEPT = "Confirmo a entrada fora da faixa etária";

function Host({ age, ids, named }: { age: number; ids: string[]; named?: boolean }) {
  const [value, setValue] = useState<AgeConfirmation[]>([]);
  const warnings = ageWarnings(age, CLASSES, ids);
  return (
    <>
      <AgeRangeConfirm warnings={warnings} name={named ? (id) => CLASSES.find((c) => c.id === id)?.name : undefined} value={value} onChange={setValue} />
      <p>{pendingAge(warnings, value) ? "falta confirmar" : "liberado"}</p>
    </>
  );
}

describe("aviso de faixa etária (RN-MAT-23, #1281)", () => {
  it.each([
    [12, "j", "Fora da faixa etária da turma: 12 anos, faixa 13 a 17"],
    [1, "j", "Fora da faixa etária da turma: 1 ano, faixa 13 a 17"],
    [0, "j", "Fora da faixa etária da turma: 0 anos, faixa 13 a 17"],
    [12, "a", "Fora da faixa etária da turma: 12 anos, faixa 18 ou mais"],
  ])("%i anos na turma %s: %s", (age, id, text) => {
    render(<Host age={age} ids={[id]} />);
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: ACCEPT })).not.toBeChecked();
  });

  it("turma na faixa ou sem faixa não avisa nem pede nada", () => {
    render(<Host age={15} ids={["j", "f"]} />);
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByText("liberado")).toBeInTheDocument();
  });

  it("com duas turmas, o nome vem antes e cada uma tem a própria marca", async () => {
    const user = userEvent.setup();
    render(<Host age={12} ids={["j", "b"]} named />);
    expect(screen.getByText("Judô Juvenil: fora da faixa etária da turma: 12 anos, faixa 13 a 17")).toBeInTheDocument();
    expect(screen.getByText("Judô Baby: fora da faixa etária da turma: 12 anos, faixa 2 a 3")).toBeInTheDocument();
    const [first, second] = screen.getAllByRole("checkbox", { name: ACCEPT });
    await user.click(first);
    expect(screen.getByText("falta confirmar")).toBeInTheDocument();
    await user.click(second);
    expect(screen.getByText("liberado")).toBeInTheDocument();
  });

  it("a marca vale só para o que foi visto: mudar a turma, a idade ou a faixa desmarca", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Host age={12} ids={["j"]} />);
    await user.click(screen.getByRole("checkbox", { name: ACCEPT }));
    expect(screen.getByRole("checkbox", { name: ACCEPT })).toBeChecked();
    rerender(<Host age={11} ids={["j"]} />);
    expect(screen.getByRole("checkbox", { name: ACCEPT })).not.toBeChecked();
    rerender(<Host age={12} ids={["a"]} />);
    expect(screen.getByRole("checkbox", { name: ACCEPT })).not.toBeChecked();
    expect(screen.getByText("falta confirmar")).toBeInTheDocument();
    const [seen] = ageWarnings(12, CLASSES, ["j"]);
    expect(pendingAge([{ ...seen, maxAge: 16 }], [seen])).toBe(true);
    expect(pendingAge([seen], [seen])).toBe(false);
  });
});
