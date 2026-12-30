import textosSite from "@/site/textos.pt-BR.json";
import ptBR from "./pt-BR.json";
import { flatten, type Tree } from "./textRules";

// RN-ASS-20 (issue 1266): a assinatura é um valor só; nenhuma tela fala em vaga paga, pico de vagas ou nos R$ 50,00 por Administrador.
const PROIBIDO = /(?<!\p{L})(vagas?|picos?)(?!\p{L})|R\$\s?50(?![\d.])/iu;

// "Vaga" de outro assunto (turma, limite diário) e o rótulo dos registros antigos da auditoria.
const EXCECOES = ["app:reasons.NO_VACANCY", "app:classes.form.sections.team", "app:announcements.cancel.intro", "app:audit.fields.seats"];

describe("preço único nos textos (RN-ASS-20)", () => {
  // As listas do site (seções, itens) entram por índice.
  const todos = [["app", ptBR], ["site", textosSite]].flatMap(([origem, textos]) =>
    Object.entries(flatten(JSON.parse(JSON.stringify(textos), (_, v) => (Array.isArray(v) ? { ...v } : v)) as Tree)).map(([chave, texto]) => [`${origem}:${chave}`, texto] as const),
  );

  it("nenhum texto do app nem do site fala em vaga, pico ou R$ 50", () => {
    expect(todos.filter(([chave, texto]) => PROIBIDO.test(texto) && !EXCECOES.includes(chave))).toEqual([]);
  });

  it("as exceções ainda existem e ainda precisam estar na lista", () => {
    expect(todos.filter(([chave, texto]) => PROIBIDO.test(texto) && EXCECOES.includes(chave)).map(([chave]) => chave).sort()).toEqual([...EXCECOES].sort());
  });
});
