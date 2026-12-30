import type { StudentRow, StudentRowModality } from "./types";

// Issue 799: o que todos os marcados têm em comum, tirado das próprias linhas da lista.
// Modalidade bloqueada não conta (RN-INA-04): o servidor só aceita a ativa e recusa o lote inteiro. A cobrança avulsa é a exceção: bloqueado também se cobra.
function common<T extends { id: string }>(rows: StudentRow[], of: (m: StudentRowModality) => T, blockedToo = false): T[] {
  const [first, ...rest] = rows.map((r) => new Map(r.modalities.filter((m) => blockedToo || !m.blocked).map((m) => [of(m).id, of(m)])));
  return first ? [...first.values()].filter((v) => rest.every((other) => other.has(v.id))) : [];
}

export type CommonModality = { id: string; name: string; unitId: string; modalityId: string };

/** RN-INA-06: há o que inativar quando algum marcado tem modalidade não bloqueada. */
export const hasActive = (rows: StudentRow[]) => rows.some((r) => r.modalities.some((m) => !m.blocked));
export const commonClasses = (rows: StudentRow[]) => common(rows, (m) => m.primaryClass);
export const commonUnits = (rows: StudentRow[]) => common(rows, (m) => m.unit);
/** RN-COB-11: unidades em que todos os marcados podem receber cobrança avulsa. */
export const chargeUnits = (rows: StudentRow[]) => common(rows, (m) => m.unit, true);
export const commonModalities = (rows: StudentRow[]): CommonModality[] =>
  common(rows, (m) => ({ id: `${m.unit.id}:${m.modality.id}`, name: `${m.modality.name} · ${m.unit.name}`, unitId: m.unit.id, modalityId: m.modality.id }));
