import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { RulesCard } from "./RulesCard";
import { toDraft, type RulesDraft } from "./rulesDraft";

const base = toDraft({
  formerStudentRetentionMonths: 12,
  trialRetentionMonths: 6,
  notifyGraduation: true,
});

function Harness({ canEdit = true, onChange }: { canEdit?: boolean; onChange?: (d: RulesDraft) => void }) {
  const [draft, setDraft] = useState(base);
  return (
    <RulesCard
      draft={draft}
      savedRetention={12}
      canEdit={canEdit}
      errors={{}}
      onChange={(d) => {
        setDraft(d);
        onChange?.(d);
      }}
    />
  );
}

const radios = (name: string) =>
  within(screen.getByRole("group", { name }))
    .getAllByRole("radio")
    .map((r) => r.closest("label")!.textContent);

describe("RulesCard (R5, R6, RN-ORG-13)", () => {
  it("920 CA5: o ex-aluno antigo aparece como opção", () => {
    render(<RulesCard draft={{ ...base, formerStudentRetentionMonths: "24" }} savedRetention={24} canEdit errors={{}} onChange={() => {}} />);
    expect(screen.getByRole("radio", { name: "24 meses" })).toBeChecked();
  });

  it("mostra as três regras com unidades e dicas, sem o prazo do bloqueio (#1275), limite de experimentais nem comprovante (RN-AEX-02, RF-MOD-02)", () => {
    render(<Harness />);
    expect(screen.queryByRole("group", { name: "Prazo para Bloquear por Atraso" })).not.toBeInTheDocument();
    expect(radios("Acesso de Ex-aluno ao Histórico")).toEqual(["3 meses", "6 meses", "12 meses"]);
    expect(screen.getByRole("radio", { name: "12 meses" })).toBeChecked();
    expect(screen.getByLabelText(/^Guardar Aulas experimentais sem Matrícula$/i)).toHaveValue("6");
    expect(screen.getByText(/^Depois, os dados são anonimizados$/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Experimentais por telefone|Limite de aulas experimentais/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.queryByText("Treinar em Outra Unidade")).not.toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Avisar o Aluno ao Registrar Graduação" })).toBeChecked();
    expect(screen.queryByText(/comprovante|Pode ser ligado por modalidade/)).not.toBeInTheDocument();
  });

  it("agrupa por assunto: Alunos e Aulas experimentais, cada regra sob o seu título", () => {
    render(<Harness />);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Alunos", "Aulas Experimentais"]);
    const group = (name: string) => within(screen.getByRole("heading", { name }).closest("section")!);
    expect(group("Alunos").getByRole("group", { name: "Acesso de Ex-aluno ao Histórico" })).toBeInTheDocument();
    expect(group("Alunos").getAllByRole("radio")).toHaveLength(3);
    expect(group("Aulas Experimentais").getByLabelText(/^Guardar Aulas experimentais sem Matrícula$/i)).toBeInTheDocument();
    expect(screen.queryByText(/^Regras da organização$/i)).not.toBeInTheDocument();
  });

  it("digitar, escolher e marcar devolvem o rascunho com texto nos números", async () => {
    const user = userEvent.setup();
    const seen: RulesDraft[] = [];
    render(<Harness onChange={(d) => seen.push(d)} />);
    await user.click(screen.getByRole("radio", { name: "3 meses" }));
    await user.clear(screen.getByLabelText("Guardar Aulas Experimentais sem Matrícula"));
    await user.type(screen.getByLabelText("Guardar Aulas Experimentais sem Matrícula"), "2");
    expect(seen.at(-1)).toEqual({ ...base, formerStudentRetentionMonths: "3", trialRetentionMonths: "2" });
  });

  it("somente leitura: tudo desabilitado", () => {
    render(<Harness canEdit={false} />);
    expect(screen.getByLabelText("Guardar Aulas Experimentais sem Matrícula")).toBeDisabled();
    for (const r of screen.getAllByRole("radio")) expect(r).toBeDisabled();
    expect(screen.getByRole("switch")).toBeDisabled();
  });
});
