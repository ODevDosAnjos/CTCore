import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

// #1194 (CTR-04): confere uma resposta real (status e corpo) contra docs/openapi.yaml. Só o que o contrato usa do OpenAPI 3.0.
/* eslint-disable @typescript-eslint/no-explicit-any */
export const contrato: any = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));

const deref = (x: any): any => (x?.$ref ? deref(x.$ref.slice(2).split("/").reduce((n: any, k: string) => n[k], contrato)) : x);

/** Junta o allOf num schema só. */
function juntar(schema: any): any {
  const s = deref(schema) ?? {};
  if (!s.allOf) return s;
  const partes = s.allOf.map(juntar);
  return Object.assign({}, ...partes, s, {
    allOf: undefined,
    properties: Object.assign({}, ...partes.map((p: any) => p.properties), s.properties),
    required: [...partes, s].flatMap((p: any) => p.required ?? []),
  });
}

const FORMATOS: Record<string, (v: string) => boolean> = {
  uuid: (v) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v),
  date: (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)),
  "date-time": (v) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(v),
};
const TIPOS: Record<string, (v: unknown) => boolean> = {
  object: (v) => typeof v === "object" && !Array.isArray(v),
  array: Array.isArray,
  string: (v) => typeof v === "string",
  integer: Number.isInteger,
  number: (v) => typeof v === "number",
  boolean: (v) => typeof v === "boolean",
};

function conferirValor(v: any, schema: any, onde: string): string[] {
  const s = juntar(schema);
  const opcoes: any[] | undefined = s.oneOf ?? s.anyOf;
  if (v === null) {
    const vago = !s.type && !s.properties && !s.items && !s.enum && !opcoes;
    return s.nullable || vago || s.enum?.includes(null) || opcoes?.some((o) => juntar(o).nullable) ? [] : [`${onde}: nulo não permitido`];
  }
  if (opcoes) return opcoes.map((o) => conferirValor(v, o, onde)).reduce((a, b) => (b.length < a.length ? b : a));
  const tipo = s.type ?? (s.properties ? "object" : s.items ? "array" : undefined);
  if (tipo && !TIPOS[tipo](v)) return [`${onde}: esperado ${tipo}`];
  const erros: string[] = [];
  if (s.enum && !s.enum.includes(v)) erros.push(`${onde}: valor "${v}" fora da lista`);
  if (typeof v === "string" && FORMATOS[s.format] && !FORMATOS[s.format](v)) erros.push(`${onde}: não é ${s.format}`);
  if (Array.isArray(v)) return s.items ? [...new Set(v.flatMap((x) => conferirValor(x, s.items, `${onde}[]`)))] : erros;
  if (typeof v === "object") {
    for (const k of s.required ?? []) if (!(k in v)) erros.push(`${onde}.${k}: obrigatório ausente`);
    const extra = s.additionalProperties;
    for (const [k, x] of Object.entries(v)) {
      if (s.properties?.[k]) erros.push(...conferirValor(x, s.properties[k], `${onde}.${k}`));
      else if (typeof extra === "object") erros.push(...conferirValor(x, extra, `${onde}.*`));
      else if (s.properties && extra !== true) erros.push(`${onde}.${k}: campo fora do contrato`);
    }
  }
  return erros;
}

/** Rota do contrato para um endereço (sem /api/v1 e sem a consulta); a mais literal ganha. */
export function rotaDe(metodo: string, caminho: string): string | undefined {
  const partes = caminho.split("?")[0].split("/");
  return Object.keys(contrato.paths)
    .filter((r) => {
      const p = r.split("/");
      return contrato.paths[r][metodo.toLowerCase()] && p.length === partes.length && p.every((x, i) => (x.startsWith("{") ? partes[i] !== "" : x === partes[i]));
    })
    .sort((a, b) => a.split("{").length - b.split("{").length)[0];
}

/** Diferenças entre a resposta e o contrato (vazio: confere). `corpo`: o JSON, ou undefined quando não veio JSON. */
export function conferir(metodo: string, caminho: string, status: number, corpo: unknown): string[] {
  const rota = rotaDe(metodo, caminho);
  const nome = `${metodo} ${rota ?? caminho.split("?")[0]} ${status}`;
  if (!rota) return [`${nome}: rota fora do contrato`];
  const resposta = deref(contrato.paths[rota][metodo.toLowerCase()].responses[status]);
  // Identificador malformado é 400 em qualquer rota ("Consulta inválida", nas convenções do contrato).
  if (!resposta) return status === 400 && rota.includes("{") ? [] : [`${nome}: status não declarado`];
  const json: any = Object.entries(resposta.content ?? {}).find(([tipo]) => tipo.includes("json"))?.[1];
  if (corpo === undefined) return json && !Object.keys(resposta.content).some((t) => !t.includes("json")) ? [`${nome}: o contrato promete JSON e não veio`] : [];
  if (!json) return [`${nome}: veio JSON e o contrato não declara`];
  return conferirValor(corpo, json.schema, "$").map((e) => `${nome} ${e}`);
}
