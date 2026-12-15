import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { RulesCard } from "./RulesCard";
import { toDraft, type RulesDraft } from "./rulesDraft";

const base = toDraft({
  deactivationDays: 30,
  formerStudentRetentionMonths: 12,
  trialRetentionMonths: 6,
  crossUnitTraining: "plan",
  notifyGraduation: true,
});

function Harness({ canEdit = true, onChange }: { canEdit?: boolean; onChange?: (d: RulesDraft) => void }) {
  const [draft, setDraft] = useState(base);
  return (
    <RulesCard
      draft={draft}
      canEdit={canEdit}
      errors={{}}
      onChange={(d) => {
        setDraft(d);
        onChange?.(d);
      }}
    />
  );
}

describe("RulesCard (R5, R6, RN-ORG-13)", () => {
  it("mostra as quatro regras com unidades e dicas, sem limite de experimentais nem comprovante (RN-AEX-02, RF-MOD-02)", () => {
    render(<Harness />);
    expect(screen.getByLabelText("Prazo para Bloquear por Atraso")).toHaveValue("30");
    expect(screen.getByText("15 a 90 dias")).toBeInTheDocument();
    expect(screen.getByLabelText("Acesso de Ex-aluno ao Histórico")).toHaveValue("12");
    expect(screen.getByLabelText(/^Guardar Aulas experimentais sem Matrícula$/i)).toHaveValue("6");
    expect(screen.getByText(/^Depois, os dados são anonimizados$/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Experimentais por telefone|Limite de aulas experimentais/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.getAllByRole("radio").map((r) => r.closest("label")!.textContent)).toEqual(["Sim", "Não", "Depende do Plano"]);
    expect(screen.getByRole("switch", { name: "Avisar o Aluno ao Registrar Graduação" })).toBeChecked();
    expect(screen.queryByText(/comprovante|Pode ser ligado por modalidade/)).not.toBeInTheDocument();
  });

  it("agrupa por assunto: Cobrança, Alunos e Aulas experimentais, cada regra sob o seu título", () => {
    render(<Harness />);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Cobrança", "Alunos", "Aulas Experimentais"]);
    const group = (name: string) => within(screen.getByRole("heading", { name }).closest("section")!);
    expect(group("Cobrança").getAllByRole("textbox")).toHaveLength(1);
    expect(group("Alunos").getByLabelText("Acesso de Ex-aluno ao Histórico")).toBeInTheDocument();
    expect(group("Alunos").getAllByRole("radio")).toHaveLength(3);
    expect(group("Aulas Experimentais").getByLabelText(/^Guardar Aulas experimentais sem Matrícula$/i)).toBeInTheDocument();
    expect(screen.queryByText(/^Regras da organização$/i)).not.toBeInTheDocument();
  });

  it("digitar, escolher e marcar devolvem o rascunho com texto nos números e o valor técnico do treino em outra unidade", async () => {
    const user = userEvent.setup();
    const seen: RulesDraft[] = [];
    render(<Harness onChange={(d) => seen.push(d)} />);
    await user.clear(screen.getByLabelText("Prazo para Bloquear por Atraso"));
    await user.type(screen.getByLabelText("Prazo para Bloquear por Atraso"), "45");
    await user.click(screen.getByRole("radio", { name: /^Sim$/i }));
    expect(seen.at(-1)).toEqual({
      ...base,
      deactivationDays: "45",
      crossUnitTraining: "allowed",
    });
    await user.click(screen.getByRole("radio", { name: /^Não$/i }));
    expect(seen.at(-1)?.crossUnitTraining).toBe("denied");
  });

  it("somente leitura: tudo desabilitado", () => {
    render(<Harness canEdit={false} />);
    for (const label of ["Prazo para Bloquear por Atraso", "Acesso de Ex-aluno ao Histórico", "Guardar Aulas Experimentais sem Matrícula"])
      expect(screen.getByLabelText(label)).toBeDisabled();
    for (const r of screen.getAllByRole("radio")) expect(r).toBeDisabled();
    expect(screen.getByRole("switch")).toBeDisabled();
  });
});
