import { readFileSync } from "node:fs";
import { join } from "node:path";

// Issue 894: as telas de formulário usam o rodapé fixo do modelo e nenhum rótulo traz o "*" escrito (o `Field` obrigatório já o põe).
const TELAS = [
  "features/teachers/TeacherNewPage.tsx",
  "features/teachers/TeacherEditPage.tsx",
  "features/classes/ClassFormPage.tsx",
  "features/units/NewUnitPage.tsx",
  "features/students/StudentEditPage.tsx",
  "features/charges/RenegotiatePage.tsx",
];
const JANELAS = ["features/plans/PlanFormDialog.tsx", "features/benefits/GrantBenefitDialog.tsx", "features/benefits/EditBenefitDialog.tsx"];
const VALORES = (obj: unknown): string[] => (typeof obj === "string" ? [obj] : obj && typeof obj === "object" ? Object.values(obj).flatMap(VALORES) : []);
const ler = (arquivo: string) => readFileSync(join(process.cwd(), "src", arquivo), "utf8");

describe("modelo de Formulário (issue 894)", () => {
  it.each(TELAS)("CA10: %s usa o rodapé fixo do modelo (FormFooter ou FormPage)", (tela) => {
    expect(ler(tela)).toMatch(/components\/ui\/form-footer|components\/forms\/FormPage/);
  });

  it.each(JANELAS)("CA4: %s é janela e fica com o rodapé da Modal, fora da área que rola", (janela) => {
    expect(ler(janela)).toMatch(/Modal|ModalityDialog/);
  });

  it("CA5: nenhum rótulo traduzido termina em asterisco", () => {
    const comAsterisco = VALORES(JSON.parse(ler("i18n/pt-BR.json"))).filter((v) => /\*\s*$/.test(v));
    expect(comAsterisco).toEqual([]);
  });

  it("R7: só o Field e o ReasonSelect escrevem o asterisco no código", () => {
    for (const tela of [...TELAS, "features/teachers/TeacherForm.tsx"]) expect(ler(tela)).not.toMatch(/>\s*\*\s*</);
  });
});

// Issue 954 CA7: nos formulários de página os blocos ficam em cartões iguais (`FormCard`); nenhum campo solto na página.
describe("modelo de Formulário: blocos em cartões (issue 954)", () => {
  it.each([...TELAS.filter((t) => !t.includes("TeacherNewPage") && !t.includes("TeacherEditPage")), "features/teachers/TeacherForm.tsx"])("CA7: %s monta os blocos com FormCard", (tela) => {
    expect(ler(tela)).toMatch(/<FormCard\b/);
    expect(ler(tela)).not.toMatch(/<Section\b/);
  });
});
