import ptBR from "./pt-BR.json";
import { flatten, type Tree } from "./textRules";
import { funcoesFora1Excecoes } from "./funcoesFora1Excecoes";

// R10 (RNF-57): a tela não cita função de fora da 1.0 nem versão ou limite interno.
export const TERMOS: Record<string, RegExp> = {
  diretório: /diret[óo]rio/i,
  "nome curto": /nome curto/i,
  "link público": /links? p[úu]blicos?/i,
  "débito automático": /d[ée]bito autom[áa]tico/i,
  "limite de aulas experimentais": /limite de aulas experimentais/i,
  "Pix, cartão e boleto": /pix, cart[ãa]o e boleto/i,
  "até N modalidades": /at[ée] \d+ modalidades/i,
  "Vagas ativas": /vagas ativas/i,
  "versão N": /vers[ãa]o \d/i,
  "Ainda cabem": /ainda cabem/i, // limite interno de modalidades por aluno (issue 954)
};

export const achados = (textos: Record<string, string>) =>
  Object.entries(textos).flatMap(([chave, texto]) => Object.entries(TERMOS).filter(([, re]) => re.test(texto)).map(([nome]) => `${chave}: ${nome}`));

describe("varredura de funções de fora da 1.0 nos textos (R10)", () => {
  const todos = flatten(ptBR as Tree);

  it("pt-BR.json não cita função de fora da 1.0 (fora das exceções justificadas)", () => {
    expect(achados(todos).filter((a) => !(a.split(":")[0] in funcoesFora1Excecoes))).toEqual([]);
  });

  it("as exceções apontam para chaves que existem e ainda citam um termo (a lista só diminui)", () => {
    const comTermo = achados(todos).map((a) => a.split(":")[0]);
    for (const chave of Object.keys(funcoesFora1Excecoes)) {
      expect(todos[chave], `${chave} não existe mais`).toBeDefined();
      expect(comTermo, `${chave} já cumpre: tire da lista`).toContain(chave);
    }
  });

  it("caso negativo: pega cada termo da lista", () => {
    const ruim = {
      a: "Aparece no Diretório", b: "Nome curto", c: "Links públicos", d: "Débito automático", e: "Limite de aulas experimentais",
      f: "com Pix, cartão e boleto", g: "até 10 modalidades", h: "Vagas ativas", i: "Versão 3", j: "Ainda cabem 2 modalidades ativas", ok: "Matrícula realizada",
    };
    expect(achados(ruim)).toHaveLength(10);
  });
});
