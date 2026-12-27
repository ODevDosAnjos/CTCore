import i18n from "@/i18n";
import ptBR from "./pt-BR.json";
import { flatten, m1Violations, semSingular, violations, type Tree } from "./textRules";
import { pluraisExcecoes, textosExcecoes, textosPendentes } from "./textosExcecoes";

// RNF-55: guia de textos (docs/design/textos.md).
describe("régua de textos (R9)", () => {
  const todos = flatten(ptBR as Tree);

  it("pt-BR.json cumpre a régua (fora das exceções justificadas)", () => {
    const isentas = { ...textosExcecoes, ...textosPendentes };
    expect(violations(todos, isentas)).toEqual([]);
  });

  it("as exceções apontam para chaves que existem e ainda violam", () => {
    const reprovadas = violations(todos).map((l) => l.split(":")[0]);
    for (const chave of [...Object.keys(textosExcecoes), ...Object.keys(textosPendentes)]) {
      expect(todos[chave], `${chave} não existe mais`).toBeDefined();
      expect(reprovadas, `${chave} já cumpre a régua: tire da lista`).toContain(chave);
    }
    expect(Object.keys(textosPendentes)).toEqual([]);
  });

  it("reprova o que a issue proíbe (caso negativo)", () => {
    const ruim = {
      "a.sending": "Enviando...",
      "a.nota": 'Veja "aspas" retas',
      "a.mail": "Confirme o email",
      "a.erro": "Falhou. Nada foi gravado.",
      "a.erro2": "Falhou. Nada foi alterado.",
      "dlg.title": "Novo Comunicado",
      "dlg.send": "Novo Comunicado",
      "tela.tabs.dados": "dados Pessoais",
    };
    const achou = violations(ruim).join("\n");
    for (const chave of ["a.sending", "a.nota", "a.mail", "a.erro:", "a.erro2", "dlg.send", "tela.tabs.dados"]) expect(achou).toContain(chave);
  });

  it("#1200 CA11: contagem no plural tem o par do singular (fora das exceções, que ainda valem)", () => {
    expect(semSingular(todos, pluraisExcecoes)).toEqual([]);
    expect(semSingular(todos).sort()).toEqual(Object.keys(pluraisExcecoes).sort());
    expect(semSingular({ "a.x": "{{count}} alunos ativos", "a.y": "há {{count}} dias", "a.z_other": "{{count}} dias", "a.z_zero": "{{count}} dias", "a.w": "em {{count}} s", "a.v": "{{count}} de {{total}}" })).toEqual(["a.x", "a.y"]);
  });

  it.each([
    ["portalFinance.open.selected", { value: "R$ 90,00" }, "1 selecionada · R$ 90,00", "2 selecionadas · R$ 90,00"],
    ["units.studentsLine", {}, "1 aluno ativo", "2 alunos ativos"],
    ["students.record.enrollment.enrolled", {}, "1 aluno", "2 alunos"],
    ["notifications.time.days", {}, "há 1 dia", "há 2 dias"],
    ["charges.preview.cardLine", { total: "R$ 90,00" }, "1 mensalidade · R$ 90,00", "2 mensalidades · R$ 90,00"],
    ["platform.organization.discount.couponCycles", {}, "1 ciclo", "2 ciclos"],
    ["organization.rules.daysOption", {}, "1 dia", "2 dias"],
    ["organization.rules.monthsOption", {}, "1 mês", "2 meses"],
  ])("#1200 CA11: %s com um item usa o singular", (chave, valores, um, dois) => {
    const t = i18n.t.bind(i18n) as (k: string, v: object) => string;
    expect(t(chave, { ...valores, count: 1 })).toBe(um);
    expect(t(chave, { ...valores, count: 2 })).toBe(dois);
  });

  it("aceita a M1 certa: siglas, palavras curtas, campos e separadores", () => {
    expect(m1Violations("Feriados e Recessos")).toEqual([]);
    expect(m1Violations("Nome Completo")).toEqual([]);
    expect(m1Violations("Enviar CPF por Mensagem")).toEqual([]);
    expect(m1Violations("Salvar {{count}} Aulas")).toEqual([]);
    expect(m1Violations("Alunos · ver todos")).toEqual(["ver", "todos"]);
    expect(m1Violations("Ver atrasados")).toEqual(["atrasados"]);
    expect(m1Violations("de Volta")).toEqual(["de"]);
  });
});
