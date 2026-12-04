import { api } from "@/lib/api";
import type { StudentDetail, StudentInput } from "../types";
import type { ConclusionRequest, DraftStep, EnrollmentConcluded, EnrollmentDraft, EnrollmentPreview, SavedDraft } from "./types";

export const previewEnrollment = (studentId: string, body: ConclusionRequest) => api<EnrollmentPreview>(`/students/${studentId}/enrollment/preview`, { method: "POST", body });
export const concludeEnrollment = (studentId: string, body: ConclusionRequest) => api<EnrollmentConcluded>(`/students/${studentId}/enrollment/conclude`, { method: "POST", body });
export const uploadOriginProof = (studentId: string, file: File) => {
  const form = new FormData();
  form.append("file", file, file.name);
  return api<{ proofKey: string }>(`/students/${studentId}/enrollment/origin-proof`, { method: "POST", body: form });
};
export const lookupByCpf = (cpf: string) =>
  api<{ id: string; name: string; photoUrl: string | null; enrollmentStatus: "NONE" | "ACTIVE" | "FORMER"; draftStep: DraftStep | null }>(`/students/lookup?cpf=${cpf}`);
// Rascunho da matrícula no servidor (RN-MAT-24).
export const getDraft = (studentId: string) => api<EnrollmentDraft>(`/students/${studentId}/enrollment/draft`);
export const saveDraft = (studentId: string, step: DraftStep, data: Partial<SavedDraft>) =>
  api<EnrollmentDraft>(`/students/${studentId}/enrollment/draft`, { method: "PUT", body: { step, data } });
export const discardDraft = (studentId: string) => api<void>(`/students/${studentId}/enrollment/draft`, { method: "DELETE" });
export const createStudent = (body: StudentInput) => api<StudentDetail>("/students", { method: "POST", body });
