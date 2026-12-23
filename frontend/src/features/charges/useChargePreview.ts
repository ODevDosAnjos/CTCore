import { api } from "@/lib/api";
import type { GenerationPreview } from "./types";

// Sem `unitId`, todas as unidades ao alcance. RN-COB-02: sem período; é sempre o próximo dia 1º.
export const fetchChargePreview = (unitId: string | null) => api<GenerationPreview>(`/billing/generation-preview${unitId ? `?unitId=${unitId}` : ""}`);
const base = (studentId: string, rowId: string) => `/students/${studentId}/modalities/${rowId}/next-charge`;
export const cancelNext = (studentId: string, rowId: string, reason: { reason?: string; reasonText?: string }, referenceMonth: string) =>
  api<{ chargeId: string; referenceMonth: string }>(`${base(studentId, rowId)}/cancel`, { method: "POST", body: { ...reason, referenceMonth } });
