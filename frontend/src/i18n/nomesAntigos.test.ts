import textosSite from "@/site/textos.pt-BR.json";
import ptBR from "./pt-BR.json";
import { flatten, type Tree } from "./textRules";

// Issue 1268 (D3, D6): nas telas é "academia", "Dono" e "Auxiliar". Campos ({{x}}) e marcadores ({unidade}) não são texto de tela.
const ANTIGOS = /coordenador|coordenação|administrador|unidade|organizaç(ão|ões)/i;

// Sinônimos da busca, que ninguém vê, e rótulos da auditoria de funções que saíram (o histórico continua legível).
const EXCECOES = [
  "app:search.screens.administrators",
  "app:search.screens.academySettings",
  "app:audit.actions.link_units_changed",
  "app:audit.actions.unit_deactivated",
  "app:audit.actions.unit_payment_account_changed",
  "app:audit.fields.unitIds",
  "app:audit.fields.keptUnitIds",
  "app:audit.fields.removedUnitIds",
  "app:audit.fields.validOtherUnits",
  "app:audit.fields.crossUnitTraining",
  "app:audit.values.UNITS",
];

describe("nomes antigos nos textos (issue 1268)", () => {
  // As listas do site (seções, itens) entram por índice.
  const comNomeAntigo = [["app", ptBR], ["site", textosSite]]
    .flatMap(([origem, textos]) =>
      Object.entries(flatten(JSON.parse(JSON.stringify(textos), (_, v) => (Array.isArray(v) ? { ...v } : v)) as Tree)).map(([chave, texto]) => [`${origem}:${chave}`, texto] as const),
    )
    .filter(([, texto]) => ANTIGOS.test(texto.replace(/\{+[^}]*\}+/g, "")))
    .map(([chave]) => chave);

  it("nenhum texto do app nem do site usa os nomes antigos", () => {
    expect(comNomeAntigo.filter((chave) => !EXCECOES.includes(chave))).toEqual([]);
  });

  it("as exceções ainda existem e ainda precisam estar na lista", () => {
    expect(comNomeAntigo.filter((chave) => EXCECOES.includes(chave)).sort()).toEqual([...EXCECOES].sort());
  });
});
