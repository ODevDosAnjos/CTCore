import { api } from "@/lib/api";
import type { Choice } from "@/features/students/ModalityPickers";
import type { Slot } from "@/features/students/modalityDialogSummary";
import { useResource } from "@/features/students/useStudentRecord";
import type { PortalRequest, PortalRequestKind } from "@/features/portal-requests/types";

// Espelham PortalStudentCard e PortalRequestOptions do OpenAPI.
export interface PortalStudentCard {
  id: string;
  name: string;
  self: boolean;
}
export interface ClassOption extends Choice {
  schedule: Slot[];
  // Nulo: o titular está inativo (RN-PRO-05).
  teacher: string | null;
  available: boolean;
  unavailableReason: "AGE" | null;
}
export interface PlanOption extends Choice {
  valueCents: number;
  available: boolean;
  unavailableReason: "AGE" | null;
}
export interface ModalityOption {
  modalityRowId: string;
  modality: string;
  unitId: string;
  unit: string;
  currentClass: Choice;
  currentPlan: Choice;
  closureRequestedAt: string | null;
  classes: ClassOption[];
  plans: PlanOption[];
  /** RN-INA-13: pausada, sem turmas nem planos; dela só se pede o encerramento. */
  paused?: boolean;
}
export interface OfferOption {
  unitId: string;
  unit: string;
  modalityId: string;
  modality: string;
}
/** Contato da unidade e os pedidos ligados nela (RN-MAT-16a). */
export interface PortalRequestUnit {
  unitId: string;
  unit: string;
  phone: string | null;
  email: string | null;
  classChange: boolean;
  newModality: boolean;
  planChange: boolean;
}
export interface RequestOptions {
  modalities: ModalityOption[];
  offers: OfferOption[];
  units: PortalRequestUnit[];
}
export interface NewRequest {
  kind: PortalRequestKind;
  modalityRowId?: string;
  targetClassId?: string;
  targetPlanId?: string;
  targetUnitId?: string;
  targetModalityId?: string;
  reason?: string;
  reasonText?: string;
  note?: string;
}

export const usePortalStudents = () => useResource<PortalStudentCard[]>("/portal/students");
export const useRequestOptions = (studentId: string | null) => useResource<RequestOptions>(studentId ? `/portal/students/${studentId}/request-options` : null);
export const useMyRequests = (studentId: string | null) => useResource<PortalRequest[]>(studentId ? `/portal/students/${studentId}/requests` : null);
export const createRequest = (studentId: string, body: NewRequest) => api<PortalRequest>(`/portal/students/${studentId}/requests`, { method: "POST", body });
