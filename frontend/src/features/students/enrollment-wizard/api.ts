import { api } from "@/lib/api";
import type { ConclusionRequest, DraftStep, EnrollmentConcluded, EnrollmentDraft, EnrollmentPreview, GuardianFound, NewStudentInput, SavedDraft } from "./types";

// Aluno que já existe usa as rotas dele; o novo (sem `studentId`) só nasce na conclusão (RN-MAT-24).
export const previewEnrollment = (studentId: string | undefined, body: ConclusionRequest & { birthDate?: string }) =>
  api<EnrollmentPreview>(studentId ? `/students/${studentId}/enrollment/preview` : "/enrollments/preview", { method: "POST", body });
export const concludeEnrollment = (studentId: string, body: ConclusionRequest) => api<EnrollmentConcluded>(`/students/${studentId}/enrollment/conclude`, { method: "POST", body });
export const concludeNew = (student: NewStudentInput, body: ConclusionRequest) => api<EnrollmentConcluded>("/enrollments/conclude", { method: "POST", body: { student, ...body } });
export const uploadOriginProof = (studentId: string | undefined, file: File) => {
  const form = new FormData();
  form.append("file", file, file.name);
  return api<{ proofKey: string }>(studentId ? `/students/${studentId}/enrollment/origin-proof` : "/enrollments/origin-proof", { method: "POST", body: form });
};
export const lookupByCpf = (cpf: string) =>
  api<{ id: string; name: string; photoUrl: string | null; enrollmentStatus: "NONE" | "ACTIVE" | "INACTIVE" | "FORMER"; draftStep: DraftStep | null }>(`/students/lookup?cpf=${cpf}`);
export const guardianLookupPath = (cpf: string) => `/guardians/lookup?cpf=${cpf}`;
export type { GuardianFound };
// Rascunho da matrícula no servidor, pelo CPF (RN-MAT-24).
export const getDraft = (cpf: string) => api<EnrollmentDraft>(`/enrollment-drafts?cpf=${cpf}`);
export const saveDraft = (cpf: string, step: DraftStep, data: Partial<SavedDraft>) => api<EnrollmentDraft>("/enrollment-drafts", { method: "PUT", body: { cpf, step, data } });
export const discardDraft = (cpf: string) => api<void>(`/enrollment-drafts?cpf=${cpf}`, { method: "DELETE" });
