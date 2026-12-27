import contrato from "./contratoConsultas.json";

// #1194: o mock recusa a consulta que o servidor recusa. As regras vêm de docs/openapi.yaml, na tabela gerada por `npm run contrato:mock`.
export interface ParametroDeConsulta {
  type?: string;
  format?: string;
  enum?: string[];
  minimum?: number;
  maximum?: number;
  pattern?: string;
  /** Lista: "," quando vem num valor só; "&" quando o nome se repete. */
  lista?: "," | "&";
  maxItems?: number;
}
export type TabelaDeConsultas = Record<string, { status: number; params: Record<string, ParametroDeConsulta> }>;

// Única exceção: o id de aula do mock é composto (turma, data e hora), não um UUID.
const semConferencia = (rota: string, param: string) => rota === "/students/simple" && param === "lessonId";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** Data que existe, de 1900 a 2199: o mesmo intervalo do servidor (convenções do contrato). */
const dataValida = (v: string) => {
  const d = new Date(`${v}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v) && v >= "1900-01-01" && v <= "2199-12-31";
};
/** Quem recusa é a conversão do servidor, antes da rota: sempre 400. */
const malformado = (p: ParametroDeConsulta, v: string) => (p.format === "uuid" && !UUID.test(v)) || (p.type === "integer" && !/^[+-]?\d+$/.test(v));
const foraDaRegra = (p: ParametroDeConsulta, v: string) =>
  (p.enum !== undefined && !p.enum.includes(v)) ||
  (p.format === "date" && !dataValida(v)) ||
  (p.minimum !== undefined && Number(v) < p.minimum) ||
  (p.maximum !== undefined && Number(v) > p.maximum) ||
  (p.pattern !== undefined && !new RegExp(p.pattern).test(v));

/** Primeiro parâmetro inválido da consulta, com o status do servidor; null se a consulta é aceita. Ausente, vazio e fora do contrato passam, como lá. */
export function consultaInvalida(rota: string, consulta: URLSearchParams): { status: number; field: string; message: string } | null {
  const regra = (contrato as TabelaDeConsultas)[rota];
  if (!regra) return null;
  for (const [field, p] of Object.entries(regra.params)) {
    if (semConferencia(rota, field)) continue;
    const bruto = p.lista === "&" ? consulta.getAll(field) : p.lista ? (consulta.get(field) ?? "").split(p.lista) : [consulta.get(field) ?? ""];
    const valores = bruto.filter((v) => v !== "");
    if (valores.some((v) => malformado(p, v))) return { status: 400, field, message: "valor inválido" };
    if (p.maxItems !== undefined && valores.length > p.maxItems) return { status: regra.status, field, message: `no máximo ${p.maxItems} valores` };
    if (valores.some((v) => foraDaRegra(p, v))) return { status: regra.status, field, message: "valor inválido" };
  }
  return null;
}
