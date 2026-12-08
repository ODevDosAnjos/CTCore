import ptBR from "./pt-BR.json";
import { flatten, m1Violations, violations, type Tree } from "./textRules";
import { textosExcecoes, textosPendentes } from "./textosExcecoes";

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

  it("aceita a M1 certa: siglas, palavras curtas, campos e separadores", () => {
    expect(m1Violations("Feriados e Recessos")).toEqual([]);
    expect(m1Violations("Nome Completo")).toEqual([]);
    expect(m1Violations("Enviar CPF por WhatsApp")).toEqual([]);
    expect(m1Violations("Salvar {{count}} Aulas")).toEqual([]);
    expect(m1Violations("Alunos · ver todos")).toEqual(["ver", "todos"]);
    expect(m1Violations("Ver atrasados")).toEqual(["atrasados"]);
    expect(m1Violations("de Volta")).toEqual(["de"]);
  });
});
