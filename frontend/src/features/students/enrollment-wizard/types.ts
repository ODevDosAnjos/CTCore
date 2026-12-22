import type { ReasonValue } from "@/features/reasons/reasons";
import type { Enrollment, EnrollmentStatus } from "../types";

// Espelha EnrollmentConclusionRequest, EnrollmentPreview, EnrollmentConcluded e OriginProofStored do OpenAPI (RF-MAT-01, #67). Valores em centavos.
export interface BenefitInput {
  type: "PERCENT" | "AMOUNT";
  value: number;
  reason: string;
  reasonText?: string;
  validUntil?: string | null;
}
export interface OriginInput {
  levelId: string;
  degree: number;
  achievedOn?: string | null;
  proofKey?: string | null;
}
export interface ConclusionModality {
  unitId: string;
  modalityId: string;
  primaryClassId: string;
  otherClassIds: string[];
  planId: string;
  benefit?: BenefitInput | null;
  origin?: OriginInput | null;
}
export interface ConclusionUnit {
  unitId: string;
  feeExempt?: boolean;
  feeExemptReason?: string | null;
  feeExemptReasonText?: string | null;
}
export interface ConclusionRequest {
  modalities: ConclusionModality[];
  units: ConclusionUnit[];
  portalRequestId?: string;
}
export interface PreviewModality {
  unitId: string;
  modalityId: string;
  planId: string;
  planName: string;
  planCents: number;
  discountCents: number;
  monthlyCents: number;
}
export interface PreviewUnit {
  unitId: string;
  unitName: string;
  dueDay: number;
  firstDueOn: string;
  toleranceDays: number;
  feeCents: number;
  feeExempt: boolean;
  feeExemptReason: string | null;
  feeExemptReasonText: string | null;
  firstChargeCents: number;
  secondDueOn: string;
}
export interface OpenDebt {
  count: number;
  totalCents: number;
}
export interface EnrollmentPreview {
  modalities: PreviewModality[];
  units: PreviewUnit[];
  openDebt: OpenDebt;
}
export interface EnrollmentCharge {
  id: string;
  type: "MONTHLY" | "ENROLLMENT_FEE";
  unitId: string;
  referenceMonth: string | null;
  dueOn: string;
  toleranceDays: number;
  amountCents: number;
}
export type InviteStatus = "SENT" | "FAILED" | "MINOR" | "EXISTING_ACCOUNT" | "NO_EMAIL";
export interface EnrollmentConcluded {
  enrollment: Enrollment;
  summary: EnrollmentPreview;
  termPending: boolean;
  inviteStatus: InviteStatus;
  charges: EnrollmentCharge[];
}

// Rascunho do assistente: fica no componente e é guardado no servidor a partir do cadastro do aluno (RN-MAT-24, `useEnrollmentDraft`); nada em
// armazenamento do navegador.
export interface BenefitDraft {
  on: boolean;
  type: "PERCENT" | "AMOUNT";
  percent: string;
  amount: number | null;
  reason: ReasonValue;
  validUntil: string;
}
export interface OriginDraft {
  on: boolean;
  levelId: string;
  degree: string;
  achievedOn: string;
  proofKey: string;
  proofName: string;
  proofRequired: boolean;
}
export interface ModalityDraft {
  key: string;
  unitId: string;
  modalityId: string;
  primaryClassId: string;
  otherClassIds: string[];
  planId: string;
  benefit: BenefitDraft;
  origin: OriginDraft;
}
export interface UnitDraft {
  feeExempt: boolean;
  feeExemptReason: ReasonValue;
}
export type DraftStep = "STUDENT" | "MODALITIES" | "SUMMARY";
export interface WizardStudent {
  id: string;
  name: string;
  photoUrl: string | null;
  enrollmentStatus: EnrollmentStatus;
  /** Etapa do rascunho guardado (RN-MAT-24); nulo sem rascunho. */
  draftStep?: DraftStep | null;
}
// Espelha EnrollmentDraft do OpenAPI: `data` é opaco para o servidor.
export interface SavedDraft {
  modalities: ModalityDraft[];
  units: Drafts;
}
export interface EnrollmentDraft {
  step: DraftStep;
  data: Partial<SavedDraft>;
  updatedAt: string;
}
export type Drafts = Record<string, UnitDraft>;

// Espelha ClassWarnings do OpenAPI (RF-MAT-02, #68).
export interface ClassWarnings {
  studentAge: number;
  ageRange: { id: string; name: string; minAge: number; maxAge: number | null } | null;
  ageOutOfRange: boolean;
  capacity: number | null;
  activeStudents: number;
  overCapacity: boolean;
}

// Rascunho da etapa 1 (fica no Wizard para não se perder ao voltar). CPF e celular são só dígitos.
export interface GuardianDraft {
  key: string;
  name: string;
  cpf: string;
  email: string;
  phone: string;
  financial: boolean;
}
export interface StudentDraft {
  cpf: string;
  unitId: string;
  name: string;
  birthDate: string;
  email: string;
  phone: string;
  postalCode: string;
  street: string;
  number: string;
  district: string;
  city: string;
  state: string;
  referral: string;
  emergencyName: string;
  emergencyRelationship: string;
  emergencyPhone: string;
  guardians: GuardianDraft[];
  photo: Blob | null;
}
let guardianSeq = 0;
export const newGuardian = (financial: boolean): GuardianDraft => ({ key: `g${++guardianSeq}`, name: "", cpf: "", email: "", phone: "", financial });
export const emptyStudentDraft = (): StudentDraft => ({
  cpf: "", unitId: "", name: "", birthDate: "", email: "", phone: "", postalCode: "", street: "", number: "", district: "", city: "", state: "",
  referral: "", emergencyName: "", emergencyRelationship: "", emergencyPhone: "", guardians: [newGuardian(true)], photo: null,
});
