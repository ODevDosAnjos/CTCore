import type { StudentRow, StudentRowModality } from "./types";

// Issue 799: o que todos os marcados têm em comum, tirado das próprias linhas da lista.
// Modalidade bloqueada ou pausada não conta (RN-INA-04, RN-INA-13): o servidor só aceita a ativa e recusa o lote inteiro. A cobrança avulsa é a exceção: também se cobra.
const isActive = (m: StudentRowModality) => !m.blocked && !m.paused;

function common<T extends { id: string }>(rows: StudentRow[], of: (m: StudentRowModality) => T, inactiveToo = false): T[] {
  const [first, ...rest] = rows.map((r) => new Map(r.modalities.filter((m) => inactiveToo || isActive(m)).map((m) => [of(m).id, of(m)])));
  return first ? [...first.values()].filter((v) => rest.every((other) => other.has(v.id))) : [];
}

export type CommonModality = { id: string; name: string; modalityId: string };

/** RN-INA-06: há o que bloquear quando algum marcado tem modalidade ativa. */
export const hasActive = (rows: StudentRow[]) => rows.some((r) => r.modalities.some(isActive));
/** RN-INA-06: há o que reativar quando algum marcado tem modalidade bloqueada ou pausada. */
export const hasStopped = (rows: StudentRow[]) => rows.some((r) => r.modalities.some((m) => !isActive(m)));
export const commonClasses = (rows: StudentRow[]) => common(rows, (m) => m.primaryClass);
export const commonUnits = (rows: StudentRow[]) => common(rows, (m) => m.unit);
/** RN-COB-11: unidades em que todos os marcados podem receber cobrança avulsa. */
export const chargeUnits = (rows: StudentRow[]) => common(rows, (m) => m.unit, true);
export const commonModalities = (rows: StudentRow[]): CommonModality[] =>
  common(rows, (m) => ({ id: `${m.unit.id}:${m.modality.id}`, name: m.modality.name, modalityId: m.modality.id }));
