import { api } from "@/lib/api";
import { useResource } from "@/features/students/useStudentRecord";
import type { GenerationPreview } from "./types";

// Sem unidade escolhida não há pedido (a rota exige `unitId`). RN-COB-02: sem período; é sempre o próximo dia 1º.
export const useChargePreview = (unitId: string | null) => useResource<GenerationPreview>(unitId ? `/billing/generation-preview?unitId=${unitId}` : null);
const base = (studentId: string, rowId: string) => `/students/${studentId}/modalities/${rowId}/next-charge`;
export const cancelNext = (studentId: string, rowId: string, reason: { reason?: string; reasonText?: string }, referenceMonth: string) =>
  api<{ chargeId: string; referenceMonth: string }>(`${base(studentId, rowId)}/cancel`, { method: "POST", body: { ...reason, referenceMonth } });
