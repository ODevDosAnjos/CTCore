import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { EXCECOES } from "./baseComponentClasses.excecoes";

// RNF-60: componente base não leva classe de cor nem de espaçamento de quem o usa; isso é variante dele.
// Limite (D5): só `className` literal ou `{`...`}` direto no JSX; o que é montado por cn() ou variável não é visto.
const SRC = join(process.cwd(), "src");
const FORA_DA_BASE = ["Card", "Section", "Modal", "ConfirmDialog", "SidePanel", "Stepper", "ReasonSelect"];

const TEXTO_NAO_COR = /^(?:left|right|center|start|end|justify|wrap|nowrap|balance|pretty|ellipsis|clip|xs|sm|base|lg|\d?xl|\[\d.*)$/;
const BORDA_NAO_COR = /^(?:[trblxyse]?(?:-?\d+)?|solid|dashed|dotted|double|none|collapse|separate|spacing.*|\[\d.*)$/;
const ESPACO = /^-?(?:p|px|py|pt|pr|pb|pl|ps|pe|m|mx|my|mt|mr|mb|ml|ms|me|gap|gap-x|gap-y)-|^space-[xy]-/;

export function classeProibida(token: string): boolean {
  const c = token.replace(/^(?:[^\s:[]|\[[^\]]*\])*:/, "").replace(/^!/, ""); // tira md:, hover:, dark: ...
  if (/^(?:bg|ring|shadow)-/.test(c)) return true;
  if (c.startsWith("text-")) return !TEXTO_NAO_COR.test(c.slice(5));
  if (c.startsWith("border-")) return !BORDA_NAO_COR.test(c.slice(7));
  return ESPACO.test(c);
}

/** Texto da abertura `<Nome ...>`, do `<` até o `>` que fecha a marca (fora de chaves e aspas). */
function abertura(src: string, ini: number): string {
  let fund = 0;
  let aspas = "";
  for (let i = ini; i < src.length; i++) {
    const ch = src[i];
    if (aspas) {
      if (ch === aspas && src[i - 1] !== "\\") aspas = "";
    } else if (ch === '"' || ch === "'" || ch === "`") aspas = ch;
    else if (ch === "{") fund++;
    else if (ch === "}") fund--;
    else if (ch === ">" && fund === 0 && src[i - 1] !== "=") return src.slice(ini, i);
  }
  return src.slice(ini);
}

/** Posição do `className=` do próprio componente (fora de chaves, para não pegar o de um filho passado em prop); tag.length se não houver. */
function posClassName(tag: string): number {
  let fund = 0;
  let aspas = "";
  for (let i = 0; i < tag.length; i++) {
    const ch = tag[i];
    if (aspas) {
      if (ch === aspas && tag[i - 1] !== "\\") aspas = "";
    } else if (ch === '"' || ch === "'" || ch === "`") aspas = ch;
    else if (ch === "{") fund++;
    else if (ch === "}") fund--;
    else if (fund === 0 && tag.startsWith("className=", i) && /\s/.test(tag[i - 1] ?? "")) return i;
  }
  return tag.length;
}

export function achadosNoCodigo(src: string, nomes: string[]): { componente: string; classes: string[]; linha: number }[] {
  const re = new RegExp(`<(${nomes.join("|")})(?=[\\s/>])`, "g");
  return [...src.matchAll(re)].flatMap((m) => {
    const tag = abertura(src, m.index!);
    const cn = /^className=(?:"([^"]*)"|\{\s*"([^"]*)"\s*\}|\{\s*`([^`$]*)`\s*\})/.exec(tag.slice(posClassName(tag)));
    const classes = (cn?.[1] ?? cn?.[2] ?? cn?.[3] ?? "").split(/\s+/).filter(classeProibida);
    return classes.length ? [{ componente: m[1], classes, linha: src.slice(0, m.index).split("\n").length }] : [];
  });
}

function arquivos(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return ["test", "dev"].includes(e.name) || p === join(SRC, "components", "ui") ? [] : arquivos(p);
    return /\.tsx$/.test(e.name) && !/\.test\.tsx$/.test(e.name) ? [p] : [];
  });
}

function componentesBase(): string[] {
  const ui = join(SRC, "components", "ui");
  const nomes = readdirSync(ui)
    .filter((f) => /\.tsx$/.test(f) && !/\.test\.tsx$/.test(f))
    .flatMap((f) => [...readFileSync(join(ui, f), "utf8").matchAll(/^export (?:function|const) ([A-Z][a-z]\w*)/gm)].map((m) => m[1]));
  return [...new Set([...nomes, ...FORA_DA_BASE])];
}

describe("RNF-60: componente base sem classe de cor ou espaçamento de fora", () => {
  it("o padrão reprova mt-3 e aceita tamanho e posição", () => {
    const uso = (cls: string) => achadosNoCodigo(`<Button className="${cls}">x</Button>`, ["Button"]);
    expect(uso("mt-3")).toHaveLength(1);
    expect(uso("md:px-3 bg-muted text-danger border-primary gap-2")).toEqual([expect.objectContaining({ classes: ["md:px-3", "bg-muted", "text-danger", "border-primary", "gap-2"] })]);
    expect(uso("min-h-11 w-full text-sm text-center border-t rounded-md flex self-end")).toEqual([]);
    expect(achadosNoCodigo("<Input\n  onChange={(e) => go(e)}\n  className={`pr-20`}\n/>", ["Input"])).toHaveLength(1);
    expect(achadosNoCodigo('<Banner className={cn("mb-4")}>x</Banner>', ["Banner"])).toEqual([]);
    expect(achadosNoCodigo('<Modal footer={<Button className="mr-auto" />} title="x">y</Modal>', ["Modal"])).toEqual([]);
  });

  it("os usos fora da pasta do componente são exatamente a lista de exceções", () => {
    const nomes = componentesBase();
    const achados = new Map<string, { classes: Set<string>; linhas: number[] }>();
    for (const f of arquivos(SRC)) {
      const rel = relative(SRC, f).split(sep).join("/");
      for (const a of achadosNoCodigo(readFileSync(f, "utf8"), nomes)) {
        const k = `${rel}|${a.componente}`;
        const v = achados.get(k) ?? { classes: new Set<string>(), linhas: [] };
        a.classes.forEach((c) => v.classes.add(c));
        v.linhas.push(a.linha);
        achados.set(k, v);
      }
    }
    const lista = new Map(EXCECOES.map((e) => [`${e.arquivo}|${e.componente}`, [...e.classes].sort().join(" ")]));
    const erros: string[] = [];
    for (const [k, v] of achados) {
      const atual = [...v.classes].sort().join(" ");
      const [arq, comp] = k.split("|");
      if (!lista.has(k)) erros.push(`${arq}:${v.linhas[0]}: <${comp} className> com "${atual}": use variante do componente ou acrescente na lista de exceções`);
      else if (lista.get(k) !== atual) erros.push(`${arq}:${v.linhas[0]}: <${comp}> mudou de "${lista.get(k)}" para "${atual}": ajuste a lista (ela só pode diminuir)`);
    }
    for (const k of lista.keys()) if (!achados.has(k)) erros.push(`${k.replace("|", " <") }>: exceção que não é mais achada, remova da lista`);
    expect(erros).toEqual([]);
  });

  it("toda exceção tem motivo e issue", () => {
    for (const e of EXCECOES) {
      expect(e.motivo.length, `${e.arquivo} ${e.componente}`).toBeGreaterThan(10);
      expect(e.issue, `${e.arquivo} ${e.componente}`).toMatch(/^\d+$/);
    }
  });
});
