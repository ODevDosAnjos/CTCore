// Regras do guia de textos (docs/design/textos.md, RNF-55). Funções puras, usadas só pelo teste (fora do bundle).
export type Tree = { [k: string]: string | Tree };
export type Flat = Record<string, string>;

export function flatten(node: Tree, path = ""): Flat {
  const out: Flat = {};
  for (const [k, v] of Object.entries(node)) {
    if (typeof v === "string") out[`${path}${k}`] = v;
    else Object.assign(out, flatten(v, `${path}${k}.`));
  }
  return out;
}

// M1: ficam em minúscula quando não abrem o texto.
const CURTAS = new Set(
  "a o as os e ou de da do das dos em no na nos nas por pelo pela para com sem ao à aos às um uma que se".split(" "),
);

const SEPARADORES = new Set(["·", "›", "/", "—", "-", "+", "|"]);

// Remove os campos {{x}} (o valor vem de fora) antes de olhar o texto.
const semCampos = (t: string) => t.replace(/\{\{[^}]*\}\}/g, "§");

/** Palavras que a M1 reprova: inicial minúscula fora da lista de palavras curtas, ou palavra curta abrindo o texto. */
export function m1Violations(texto: string): string[] {
  const ruins: string[] = [];
  let abre = true;
  for (const bruta of semCampos(texto).split(/\s+/).filter(Boolean)) {
    if (SEPARADORES.has(bruta)) {
      abre = true;
      continue;
    }
    const palavra = bruta.replace(/^[(“"'¿¡]+/, "");
    const letra = palavra[0];
    if (!letra || !/\p{Ll}/u.test(letra)) {
      abre = false;
      continue;
    }
    if (!(CURTAS.has(palavra.replace(/[.,;:!?”"')]+$/, "")) && !abre)) ruins.push(bruta);
    abre = false;
  }
  return ruins;
}

const ULTIMA = (k: string) => k.split(".").at(-1) ?? k;
const PAI = (k: string) => k.split(".").at(-2) ?? "";

const BOTOES = new Set([
  "button", "newButton", "submit", "submit_one", "submit_other", "confirm", "save", "saveEdit", "saveFollowing",
  "send", "create", "cancel", "back", "next", "close", "edit", "add", "retry", "reactivate", "deactivate",
  "download", "resend", "schedule", "scheduleSend", "saveDraft", "publish",
]);

/** Chave cujo texto é título, aba, coluna ou botão: o que a M1 cobre no teste. */
export function isM1Key(chave: string): boolean {
  const l = ULTIMA(chave);
  return (
    /^(menu|settingsIndex).items.|^permissionsTable.seals./.test(chave) || l === "title" || l.endsWith("Title") || PAI(chave) === "tabs" || PAI(chave) === "columns" || /^col[A-Z]/.test(l) || BOTOES.has(l)
  );
}

const PROIBIDOS: [RegExp, string][] = [
  [/\.\.\./, "três pontos (use …)"],
  [/"/, "aspas retas (use “ ”)"],
  [/\bemail\b/i, "email (use e-mail)"],
  [/Nada foi (gravado|alterado|publicado|enviado)/, "Nada foi gravado/alterado (use Nada foi salvo.)"],
];

const TITULOS_DE_JANELA = ["title", "titleNew", "titleEdit", "modalTitle"];

/**
 * Devolve uma linha por problema, com a chave. `excecoes` (chave → motivo) isenta só a M1.
 * Botão de janela que repete o título dela: irmãos `title` e `confirm`/`submit`/`save`… com o mesmo texto.
 */
export function violations(textos: Flat, excecoes: Record<string, string> = {}): string[] {
  const out: string[] = [];
  for (const [chave, texto] of Object.entries(textos)) {
    const semVar = semCampos(texto);
    for (const [re, motivo] of PROIBIDOS) if (re.test(semVar)) out.push(`${chave}: ${motivo}`);
    if (isM1Key(chave) && !(chave in excecoes)) {
      const ruins = m1Violations(texto);
      if (ruins.length) out.push(`${chave}: M1, inicial minúscula em ${ruins.join(", ")}`);
    }
    const pai = chave.slice(0, Math.max(0, chave.length - ULTIMA(chave).length - 1));
    if (BOTOES.has(ULTIMA(chave)) && !chave.endsWith("cancel") && !chave.endsWith("back") && !chave.endsWith("close")) {
      for (const t of TITULOS_DE_JANELA) {
        const titulo = textos[`${pai}.${t}`];
        if (titulo !== undefined && titulo.toLowerCase() === texto.toLowerCase() && !(chave in excecoes))
          out.push(`${chave}: botão repete o título da janela (${pai}.${t})`);
      }
    }
  }
  return out;
}

/** #1200: `{{count}}` (ou `{{shown}}`) seguido de plural exige o par `_one`/`_other`; sem ele, a tela mostra "1 alunos". */
export function semSingular(textos: Flat, excecoes: Record<string, string> = {}): string[] {
  return Object.entries(textos)
    .filter(([chave, texto]) => !/_(zero|one|other)$/.test(chave) && /\{\{(count|shown)\}\}\s+\p{L}+s(?!\p{L})/u.test(texto) && !(chave in excecoes))
    .map(([chave]) => chave);
}
