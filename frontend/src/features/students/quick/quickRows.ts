// RF-MAT-06: regras puras da grade do cadastro rápido (colagem, formatos, idade, limite). O servidor confere de novo.
import { formatPhone, isValidPhone, onlyDigits, parseDate } from "@/components/fields/masks";
import type { AgeConfirmation } from "../ageRange";
import type { QuickRegistrationRow } from "../types";

/** Ordem das colunas, a mesma da colagem (D5). */
export const COLUMNS = ["name", "birthDate", "phone", "email", "guardianName", "guardianPhone", "modalityId", "classId", "planId", "alreadyTraining", "nextDueOn"] as const;
export type Column = (typeof COLUMNS)[number];
export const LISTS = ["modalityId", "classId", "planId"] as const;
export type ListColumn = (typeof LISTS)[number];
export const MAX_ROWS = 200;

/** Nas colunas de lista, o valor é o id escolhido ou o texto colado, resolvido pelo nome quando a lista chega. */
export type QuickRow = Record<Column, string> & { key: number; confirmDuplicate: boolean; /** Turma fora da faixa etária confirmada (RN-MAT-23). */ ageConfirmation?: AgeConfirmation };
export type Option = { id: string; name: string };
export type RowError = "name" | "birthDate" | "phone" | "email" | "required" | "allOrNothing" | "notFound" | "mark" | "date" | "nextDueRequired";

export const emptyRow = (key: number): QuickRow => ({ key, confirmDuplicate: false, name: "", birthDate: "", phone: "", email: "", guardianName: "", guardianPhone: "", modalityId: "", classId: "", planId: "", alreadyTraining: "", nextDueOn: "" });
/** A coluna "Já treina aqui" sozinha não enche a linha: ela já vem marcada. */
export const isFilled = (r: QuickRow) => COLUMNS.some((c) => c !== "alreadyTraining" && r[c].trim() !== "");

export const normalize = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase().replace(/\s+/g, " ");
export const matchOption = <T extends Option>(value: string, options: T[]): T | undefined =>
  value ? (options.find((o) => o.id === value) ?? options.find((o) => normalize(o.name) === normalize(value))) : undefined;

const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** dd/mm/aaaa ou aaaa-mm-dd, em aaaa-mm-dd; null se não der. */
export function parseDay(text: string): string | null {
  const s = text.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  const parts = iso ? [iso[3], iso[2], iso[1]] : br ? [br[1], br[2], br[3]] : null;
  return parts ? parseDate(`${parts[0].padStart(2, "0")}/${parts[1].padStart(2, "0")}/${parts[2]}`) : null;
}

/** Nascimento: uma data no passado. */
export function parseBirth(text: string, today: Date): string | null {
  const day = parseDay(text);
  return day && day < isoDay(today) ? day : null;
}

/** "Já treina aqui" (RN-MAT-26): vazio é o padrão, Sim; "no" é Não; outro texto colado fica como veio, para a célula acusar. */
export function readMark(text: string): string {
  const s = normalize(text);
  return ["", "sim", "s"].includes(s) ? "" : ["nao", "n", "no"].includes(s) ? "no" : text.trim();
}

export function ageOn(birth: string, today: Date): number {
  const [y, m, d] = birth.split("-").map(Number);
  const before = today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d);
  return today.getFullYear() - y - (before ? 1 : 0);
}

export function isMinorRow(row: QuickRow, today: Date): boolean {
  const birth = parseBirth(row.birthDate, today);
  return birth !== null && ageOn(birth, today) < 18;
}

/** Máscara enquanto digita: só dígitos ganham as barras; outro formato (ex.: aaaa-mm-dd) fica como está. */
export function maskBirth(text: string): string {
  if (!/^[\d/]*$/.test(text)) return text;
  // Barra fora das posições da máscara (ex.: 5/3/2000): o usuário digita no próprio formato.
  if ([...text.matchAll(/\//g)].some((m) => m.index !== 2 && m.index !== 5)) return text.slice(0, 10);
  const d = onlyDigits(text).slice(0, 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join("/");
}

export function withValue(row: QuickRow, column: Column, value: string): QuickRow {
  const masked =
    column === "birthDate" || column === "nextDueOn" ? maskBirth(value) : column === "phone" || column === "guardianPhone" ? formatPhone(value) : column === "alreadyTraining" ? readMark(value) : value;
  const next = { ...row, [column]: masked };
  if (column === "modalityId" && value !== row.modalityId) Object.assign(next, { classId: "", planId: "" });
  if (column === "name" || column === "birthDate") next.confirmDuplicate = false;
  if (column === "birthDate" || column === "modalityId" || column === "classId") delete next.ageConfirmation;
  return next;
}

/** Colagem a partir da célula atual: linhas por quebra, colunas por tabulação; passa de 200 linhas, preenche até o limite e avisa. */
export function pasteCells(rows: QuickRow[], rowIndex: number, column: Column, text: string, nextKey: () => number) {
  const lines = text.replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n");
  const out = [...rows];
  const changed: number[] = [];
  const start = COLUMNS.indexOf(column);
  const room = Math.max(0, MAX_ROWS - rowIndex);
  lines.slice(0, room).forEach((line, i) => {
    let row = out[rowIndex + i] ?? emptyRow(nextKey());
    line.split("\t").slice(0, COLUMNS.length - start).forEach((cell, j) => {
      const c = COLUMNS[start + j];
      const value = cell.trim();
      // Na colagem a ordem das colunas já traz turma e plano depois da modalidade: não limpa o que vem junto.
      row = c === "modalityId" ? { ...row, modalityId: value } : withValue(row, c, value);
    });
    out[rowIndex + i] = row;
    changed.push(row.key);
  });
  return { rows: out, changed, overflow: lines.length > room };
}

/** Erros de formato da linha preenchida. `lists`: id resolvido de cada coluna de lista (undefined = não achado). */
export function rowErrors(row: QuickRow, resolved: Partial<Record<ListColumn, string>>, today: Date): Partial<Record<Column, RowError>> {
  const errors: Partial<Record<Column, RowError>> = {};
  const name = row.name.trim();
  if (name.length < 2 || name.length > 80) errors.name = "name";
  if (!parseBirth(row.birthDate, today)) errors.birthDate = "birthDate";
  if (row.phone && !isValidPhone(row.phone)) errors.phone = "phone";
  if (row.email.trim() && !/^\S+@\S+\.\S+$/.test(row.email.trim())) errors.email = "email";
  if (isMinorRow(row, today)) {
    if (row.guardianName.trim().length < 2) errors.guardianName = "required";
    if (!row.guardianPhone) errors.guardianPhone = "required";
    else if (!isValidPhone(row.guardianPhone)) errors.guardianPhone = "phone";
  }
  // RN-MAT-26: o vencimento sem a matrícula também pede a matrícula completa.
  const any = LISTS.some((c) => row[c]) || row.nextDueOn !== "";
  for (const c of LISTS) {
    if (row[c] && !resolved[c]) errors[c] = "notFound";
    else if (any && !row[c]) errors[c] = "allOrNothing";
  }
  if (resolved.modalityId) {
    if (row.alreadyTraining && row.alreadyTraining !== "no") errors.alreadyTraining = "mark";
    else if (!row.alreadyTraining && !parseDay(row.nextDueOn)) errors.nextDueOn = row.nextDueOn ? "date" : "nextDueRequired";
  }
  return errors;
}

/** Corpo da linha para o servidor; matrícula só vai completa (D4) e responsável só para menor. */
export function toPayload(row: QuickRow, resolved: Partial<Record<ListColumn, string>>, today: Date): QuickRegistrationRow {
  const minor = isMinorRow(row, today);
  const full = LISTS.every((c) => resolved[c]);
  return {
    name: row.name.trim(),
    birthDate: parseBirth(row.birthDate, today) ?? undefined,
    phone: onlyDigits(row.phone) || undefined,
    email: row.email.trim() || undefined,
    guardianName: minor ? row.guardianName.trim() : undefined,
    guardianPhone: minor ? onlyDigits(row.guardianPhone) : undefined,
    ...(full ? resolved : {}),
    ...(full && !row.alreadyTraining ? { alreadyTraining: true, nextDueOn: parseDay(row.nextDueOn) ?? undefined } : {}),
    confirmDuplicate: row.confirmDuplicate || undefined,
    ageConfirmation: row.ageConfirmation,
  };
}

/** Outra linha, acima desta, com o mesmo nome (sem acento) e nascimento; devolve o índice. */
export function duplicateOfRow(rows: QuickRow[], index: number, today: Date): number | undefined {
  const key = (r: QuickRow) => {
    const birth = parseBirth(r.birthDate, today);
    return r.name.trim().length >= 2 && birth ? `${normalize(r.name)}|${birth}` : null;
  };
  const mine = key(rows[index]);
  if (!mine) return undefined;
  const found = rows.findIndex((r) => key(r) === mine);
  return found < index ? found : undefined;
}
