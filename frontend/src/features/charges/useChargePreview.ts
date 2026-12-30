import { api } from "@/lib/api";
import type { GenerationPreview } from "./types";

// O alcance é o do vínculo. RN-COB-02: sem período; é sempre o próximo dia 1º.
export const fetchChargePreview = () => api<GenerationPreview>("/billing/generation-preview");
const base = (studentId: string, rowId: string) => `/students/${studentId}/modalities/${rowId}/next-charge`;
export const cancelNext = (studentId: string, rowId: string, reason: { reason?: string; reasonText?: string }, referenceMonth: string) =>
  api<{ chargeId: string; referenceMonth: string }>(`${base(studentId, rowId)}/cancel`, { method: "POST", body: { ...reason, referenceMonth } });
