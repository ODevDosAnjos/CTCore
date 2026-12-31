import type { ReasonValue } from "@/features/reasons/reasons";
import type { AgeConfirmation } from "../ageRange";
import type { Enrollment, StudentInput } from "../types";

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
  ageConfirmations?: AgeConfirmation[];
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
  /** "Já treina aqui" (RN-MAT-26): vale para a matrícula inteira. */
  alreadyTraining?: boolean;
  nextDueOn?: string;
  confirmedCharges?: ConfirmedCharges;
}
export interface ConfirmedCharges {
  count: number;
  totalCents: number;
}
export interface ForecastItem {
  type: "MONTHLY" | "ENROLLMENT_FEE";
  unitId: string;
  modalityId: string | null;
  dueOn: string;
  /** Dia em que a tarefa diária cria a cobrança; nulo quando nasce na conclusão. */
  bornOn: string | null;
  proratedDays: number;
  amountCents: number;
}
/** As cobranças que vão nascer com o pedido (RN-MAT-26). */
export interface ChargeForecast extends ConfirmedCharges {
  charges: ForecastItem[];
}
/** A marca e o próximo vencimento, como ficam no assistente e no rascunho. */
export interface Training {
  on: boolean;
  date: string;
}
export interface PreviewModality {
  unitId: string;
  modalityId: string;
  planId: string;
  planName: string;
  planCents: number;
  discountCents: number;
  monthlyCents: number;
  /** O que se cobra agora por esta modalidade; 0 quando nada é cobrado na hora. */
  firstCents: number;
  /** Dias até o vencimento cobrados à parte (RN-PLA-10). */
  proratedDays: number;
  nextDueOn: string;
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
  /** Soma das mensalidades do mês da segunda cobrança; 0 quando nenhuma será gerada (RN-MAT-22). */
  secondChargeCents: number;
}
export interface OpenDebt {
  count: number;
  totalCents: number;
}
export interface EnrollmentPreview {
  modalities: PreviewModality[];
  units: PreviewUnit[];
  openDebt: OpenDebt;
  /** Turmas escolhidas fora da faixa etária; a conclusão pede a confirmação de cada uma (RN-MAT-23). */
  ageWarnings: AgeConfirmation[];
  forecast: ChargeForecast;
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
export type InviteStatus = "SENT" | "FAILED" | "MINOR" | "EXISTING_ACCOUNT" | "NO_EMAIL" | "EMAIL_IN_USE";
export interface EnrollmentConcluded {
  studentId: string;
  enrollment: Enrollment;
  summary: EnrollmentPreview;
  termPending: boolean;
  inviteStatus: InviteStatus;
  charges: EnrollmentCharge[];
}

// Rascunho do assistente: fica no componente e é guardado no servidor pelo CPF (RN-MAT-24, `useEnrollmentDraft`); nada em armazenamento do
// navegador e nenhum aluno existe antes de concluir.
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
  /** Turmas fora da faixa etária que a gestão confirmou; cai ao reabrir o rascunho. */
  ageConfirmations?: AgeConfirmation[];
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
  /** Etapa do rascunho guardado (RN-MAT-24); nulo sem rascunho. */
  draftStep?: DraftStep | null;
}
// Espelha EnrollmentDraft do OpenAPI: `data` é opaco para o servidor. `student` só existe para quem ainda não é aluno.
export interface SavedDraft {
  student?: StudentDraft;
  modalities: ModalityDraft[];
  units: Drafts;
  training?: Training;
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
  name: string;
  birthDate: string;
  email: string;
  phone: string;
  postalCode: string;
  street: string;
  number: string;
  complement: string;
  district: string;
  city: string;
  state: string;
  emergencyName: string;
  emergencyRelationship: string;
  emergencyPhone: string;
  guardians: GuardianDraft[];
}
export const newGuardian = (financial: boolean): GuardianDraft => ({ key: crypto.randomUUID(), name: "", cpf: "", email: "", phone: "", financial });
export const emptyStudentDraft = (): StudentDraft => ({
  cpf: "", name: "", birthDate: "", email: "", phone: "", postalCode: "", street: "", number: "", complement: "", district: "", city: "", state: "",
  emergencyName: "", emergencyRelationship: "", emergencyPhone: "", guardians: [newGuardian(true)],
});

// Espelha GuardianLookup do OpenAPI: contato e endereço só com aluno dele no alcance.
export interface GuardianFound {
  name: string;
  email: string | null;
  phone: string | null;
  address: { postalCode: string; street: string; number: string; complement: string | null; district: string; city: string; state: string } | null;
}

/** O que o Resumo e a Conclusão mostram do aluno: a ficha (quem já é aluno) ou o que foi digitado (aluno novo). */
export interface PersonInfo {
  birthDate: string;
  cpf: string | null;
  email: string | null;
  phone: string | null;
  street: string | null;
  number: string | null;
  complement?: string | null;
  district: string | null;
  city: string | null;
  state: string | null;
  emergencyName?: string | null;
  emergencyRelationship?: string | null;
  emergencyPhone?: string | null;
  guardians: { name: string; email?: string; phone: string; financial: boolean }[];
}

/** Espelha NewStudentInput do OpenAPI. */
export type NewStudentInput = Omit<StudentInput, "registeredUnitId" | "referral">;
