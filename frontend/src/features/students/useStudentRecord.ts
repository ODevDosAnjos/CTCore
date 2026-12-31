import type { ReturnLine } from "@/features/payments/ReturnNotice";
import type { BenefitRow } from "@/features/benefits/useBenefits";
import { api } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";
import type { AgeConfirmation } from "./ageRange";
import type { ChargeDecision, DueDayPreview, GraduationTimeline, EndPreview, Enrollment, StudentDetail, StudentHistoryEntry, StudentRecord, StudentUpdate } from "./types";

// GET de um recurso da ficha, guardado em cache: 403 vira "sem permissão" e 404 "não encontrado"; `reload` busca de novo (ex.: depois de vincular um responsável).
// Ao recarregar, a ficha anterior segue na tela até a nova chegar (as abas e os avisos não se perdem).
export function useResource<T>(path: string | null) {
  const { status, data, reload } = useApiQuery<T>(path);
  return { status, data, reload };
}

export function useStudentRecord(id: string) {
  return useResource<StudentRecord>(`/students/${id}/record`);
}

// Filtros e página vão ao servidor (issue 112); `query` nulo não pede.
export function useStudentHistory(id: string, query: string | null) {
  return useResource<{ items: StudentHistoryEntry[]; page: number; size: number; total: number }>(query === null ? null : `/students/${id}/history?${query}`);
}

// Linha do tempo de graduações da ficha (RF-GRA-04).
export const useStudentGraduations = (id: string) => useResource<GraduationTimeline>(`/students/${id}/graduations`);

// Matrícula do aluno (RN-MAT-01); só a gestão a lê, então `enabled` falso não faz pedido.
export function useEnrollment(id: string, enabled: boolean) {
  return useResource<Enrollment>(enabled ? `/students/${id}/enrollment` : null);
}

// Benefícios ativos do aluno (RF-ALU-03, issue 901); no máximo um por modalidade ativa (RN-BEN-01), cabem numa página.
export const useStudentBenefits = (id: string, enabled: boolean) => useResource<{ items: BenefitRow[] }>(enabled ? `/benefits?studentId=${id}&status=ACTIVE&size=25` : null);

// Trocas da matrícula (R9 a R11); cada uma devolve a matrícula inteira.
const row = (id: string, rowId: string) => `/students/${id}/modalities/${rowId}`;
export const changeClass = (id: string, rowId: string, body: { primaryClassId: string; otherClassIds: string[]; reason?: string; reasonText?: string; portalRequestId?: string; ageConfirmations?: AgeConfirmation[] }) => api<Enrollment>(`${row(id, rowId)}/class`, { method: "PUT", body });
export type StudentAgeConfirmation = Omit<AgeConfirmation, "classId"> & { studentId: string };
export const changeClassBatch = (body: { studentIds: string[]; classId: string; reason?: string; reasonText?: string; ageConfirmations?: StudentAgeConfirmation[] }) => api<{ changed: number; unchanged: number }>("/students/class-change", { method: "POST", body });
export const changePlan = (id: string, rowId: string, planId: string, reason: { reason?: string; reasonText?: string; portalRequestId?: string } = {}) => api<Enrollment>(`${row(id, rowId)}/plan`, { method: "PUT", body: { planId, ...reason } });
export const endModality = (id: string, rowId: string, body: { reason: string; reasonText?: string; note?: string; charges?: ChargeDecision[] }) => api<Enrollment>(`${row(id, rowId)}/end`, { method: "POST", body });
type SituationBody = { modalityRowIds: string[]; reason: string; reasonText?: string };
export const inactivateModalities = (id: string, body: SituationBody) => api<Enrollment>(`/students/${id}/inactivation`, { method: "POST", body });
export const reactivateModalities = (id: string, body: SituationBody & { totalCents: number }) => api<Enrollment>(`/students/${id}/reactivation`, { method: "POST", body });
// RN-PLA-10: o que a volta de cada modalidade bloqueada cobra; a soma das marcadas volta na gravação (409 se mudou).
export const useReactivationPreview = (id: string) => useResource<{ lines: ReturnLine[]; totalCents: number }>(`/students/${id}/reactivation`);
export const inactivateStudents = (body: { studentIds: string[]; reason: string; reasonText?: string }) => api<{ changed: number; unchanged: number }>("/students/inactivation", { method: "POST", body });
export const useEndPreview = (id: string, rowId: string) => useResource<EndPreview>(`${row(id, rowId)}/end-preview`);
// Dia de vencimento do aluno (RN-MAT-03): a prévia só é pedida com um dia válido e diferente do atual.
export const useDueDayPreview = (id: string, day: number | null) => useResource<DueDayPreview>(day === null ? null : `/students/${id}/enrollment/due-day?day=${day}`);
export const changeDueDay = (id: string, dueDay: number, totalCents: number) => api<Enrollment>(`/students/${id}/enrollment/due-day`, { method: "PUT", body: { dueDay, totalCents } });

// Dados pessoais completos para a janela de edição (RF-ALU-04).
export function useStudentDetail(id: string) {
  return useResource<StudentDetail>(`/students/${id}`);
}

export const updateStudent = (id: string, input: StudentUpdate) => api<StudentDetail>(`/students/${id}`, { method: "PUT", body: input });
export const uploadStudentPhoto = (id: string, photo: Blob) => {
  const form = new FormData();
  form.append("file", photo, "foto.png");
  return api<StudentDetail>(`/students/${id}/photo`, { method: "PUT", body: form });
};
export const removeStudentPhoto = (id: string) => api<StudentDetail>(`/students/${id}/photo`, { method: "DELETE" });
