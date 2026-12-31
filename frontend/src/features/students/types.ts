import type { ChargeSituation } from "@/features/charges/types";
import type { AgeConfirmation } from "./ageRange";
// Formato do servidor (docs/openapi.yaml: StudentDetail, StudentGuardianRow, StudentRef, PortalStudentCard). As telas vêm na ficha (#60), na matrícula (#67) e no portal (#89).
// ENDED: sem acesso (tirado pela gestão); EXPIRED: encerrado pelo prazo do ex-aluno (RN-INA-09), sem convite.
export type StudentGuardianAccess = "PENDING" | "ACTIVE" | "ENDED" | "EXPIRED";

export interface StudentGuardianRow {
  guardianId: string;
  name: string;
  email: string;
  phone: string;
  financial: boolean;
  access: StudentGuardianAccess;
  emailProblem: boolean;
}

export interface StudentDetail {
  id: string;
  registeredUnitId: string;
  name: string;
  birthDate: string;
  minor: boolean;
  // Endereço opcional (RN-ALU-01): sem ele, os sete campos vêm nulos.
  postalCode: string | null;
  street: string | null;
  number: string | null;
  complement: string | null;
  district: string | null;
  city: string | null;
  state: string | null;
  cpf: string | null;
  email: string | null;
  phone: string | null;
  gender: string | null;
  referral: string | null;
  emergencyName: string | null;
  emergencyRelationship: string | null;
  emergencyPhone: string | null;
  photoUrl: string | null;
  emailProblem: boolean;
  guardians: StudentGuardianRow[];
}

export interface StudentRef {
  id: string;
  name: string;
  photoUrl: string | null;
}

export interface PortalStudentCard extends StudentRef {
  self: boolean;
}

/** RN-RSP-08: os dados para a correção e o que quem lê pode mudar; o CPF só vem aqui. */
export interface StudentGuardianData {
  name: string;
  cpf: string;
  email: string;
  phone: string;
  access: StudentGuardianAccess;
  otherStudents: number;
  canChangeIdentity: boolean;
  canChangeEmail: boolean;
  canRemoveAccess: boolean;
}

export type StudentGuardianDataInput = Pick<StudentGuardianData, "name" | "cpf" | "email" | "phone">;

export interface StudentGuardianInput {
  name: string;
  cpf: string;
  email: string;
  phone: string;
  financial?: boolean;
  reason?: string;
  reasonText?: string;
}

export interface StudentInput {
  registeredUnitId: string;
  name: string;
  birthDate: string;
  // Opcional, mas todo ou nada (só o complemento é opcional): RN-ALU-01.
  postalCode?: string | null;
  street?: string | null;
  number?: string | null;
  complement?: string | null;
  district?: string | null;
  city?: string | null;
  state?: string | null;
  cpf?: string | null;
  email?: string | null;
  phone?: string | null;
  gender?: string | null;
  referral?: string | null;
  emergencyName?: string | null;
  emergencyRelationship?: string | null;
  emergencyPhone?: string | null;
  confirmDuplicate?: boolean;
  guardians?: StudentGuardianInput[];
}

// Espelha StudentRow e StudentList do OpenAPI (RF-ALU-01). CPF, e-mail, telefone, endereço e emergência nunca vêm na lista.
export type StudentSeal = "INCOMPLETE_REGISTRATION" | "EMAIL_PROBLEM" | "BIRTHDAY_TODAY" | "NEW" | "SCHOLARSHIP" | "TERM_PENDING";
export type EnrollmentStatus = "NONE" | "ACTIVE" | "INACTIVE" | "PAUSED" | "FORMER";
// Modalidade não encerrada na linha da lista (StudentRowModality); level é a faixa atual (issue 899), nula sem graduação ou com a graduação desligada.
export interface StudentRowModality {
  id: string;
  unit: { id: string; name: string };
  modality: { id: string; name: string };
  primaryClass: { id: string; name: string };
  blocked: boolean;
  /** RN-INA-13: modalidade pausada. */
  paused?: boolean;
  level: { id: string; name: string; color: string; secondaryColor: string | null; degree: number } | null;
}
// Lista simples de turma ou aula (StudentSimple): sem CPF, contato, valores nem selos.
export interface StudentSimple {
  id: string;
  name: string;
  photoUrl: string | null;
  belt: string | null;
  beltColor: string | null;
  beltSecondaryColor: string | null;
  degree: number;
  blocked: boolean;
  /** RN-INA-13; para o Professor vem sempre falso e a pausada chega como `blocked` (RN-CHK-05). */
  paused?: boolean;
}
export interface StudentRow {
  id: string;
  name: string;
  photoUrl: string | null;
  birthDate: string;
  age: number;
  minor: boolean;
  ageRange: { id: string; name: string } | null;
  registeredUnit: { id: string; name: string };
  createdAt: string;
  seals: StudentSeal[];
  status: EnrollmentStatus;
  modalities: StudentRowModality[];
  financialStatus: "OVERDUE" | "CURRENT";
}
export interface StudentList {
  items: StudentRow[];
  page: number;
  size: number;
  total: number;
  counts: { active: number; former: number; overdue: number; blocked: number };
}

// Espelha StudentRecord e StudentHistoryEntry do OpenAPI (RF-ALU-03). Na ficha reduzida do Professor faltam birthDate, seals, cpf, address e, nos responsáveis, financial e access.
export interface StudentRecordGuardian {
  guardianId: string;
  name: string;
  email?: string;
  phone?: string;
  financial?: boolean;
  access?: StudentGuardianAccess;
  emailProblem?: boolean;
}
export interface StudentRecord {
  id: string;
  name: string;
  photoUrl: string | null;
  birthDate?: string;
  age: number;
  minor: boolean;
  ageRange: { id: string; name: string } | null;
  registeredUnit: { id: string; name: string };
  seals?: StudentSeal[];
  contact?: { phone: string | null; email: string | null; emailProblem: boolean };
  cpf?: string | null;
  address?: { postalCode: string | null; street: string | null; number: string | null; complement: string | null; district: string | null; city: string | null; state: string | null };
  /** RF-MAT-06: responsável informado no cadastro rápido, ainda sem conta; só para a gestão. */
  pendingGuardian?: { name: string; phone: string } | null;
  emergency?: { name: string | null; relationship: string | null; phone: string | null };
  guardians: StudentRecordGuardian[];
  /** RF-ORG-08: só na ficha da gestão; ausente sem registro de auditoria. */
  lastChange?: { at: string; by: string | null };
  /** Quando o aluno foi anonimizado (RF-LGP-04); some quando não foi. */
  anonymizedAt?: string;
  /** RN-ACE-26, RN-ACE-29: acesso próprio do aluno adulto; só na ficha da gestão, ausente sem acesso. */
  portalAccess?: "PENDING" | "ACTIVE" | "EXPIRED";
}
/** RN-ACE-29: o resultado do convite pela ficha. */
export interface PortalInviteResult {
  inviteStatus: "SENT" | "FAILED" | "EXISTING_ACCOUNT" | "NO_EMAIL" | "EMAIL_IN_USE";
}
/** RN-ACE-26: o link do convite novo, mostrado uma única vez. */
export interface InviteLink {
  link: string;
  expiresAt: string;
}
export interface StudentHistoryEntry {
  action: string;
  at: string;
  actor: string | null;
  actorProfile: string | null;
  reason: string | null;
  reasonText: string | null;
}

// Corpo de PUT /students/{id} (RF-ALU-04): os dados pessoais de StudentInput, sem unidade de cadastro nem responsáveis.
export type StudentUpdate = Omit<StudentInput, "registeredUnitId" | "guardians">;

// RF-ALU-06 (docs/openapi.yaml: StudentBirthday): aniversariante de hoje.
export interface StudentBirthday {
  id: string;
  name: string;
  photoUrl: string | null;
  age: number;
  ageRange: { id: string; name: string } | null;
  registeredUnit: { id: string; name: string };
}

// Espelha Enrollment e EnrollmentModality do OpenAPI (RN-MAT-01, 02): a matrícula do aluno; `canEdit` vale por unidade (RN-ALU-07).
export interface EnrollmentNamed {
  id: string;
  name: string;
}
export interface EnrollmentModality {
  id: string;
  unit: EnrollmentNamed;
  modality: EnrollmentNamed;
  primaryClass: EnrollmentNamed;
  otherClasses: EnrollmentNamed[];
  plan: EnrollmentNamed;
  nextPlan: EnrollmentNamed | null;
  dueDay: number;
  status: "ACTIVE" | "BLOCKED_OVERDUE" | "BLOCKED_MANAGEMENT" | "PAUSED" | "ENDED";
  /** RN-INA-01: dia em que o atraso bloqueia a modalidade ativa; nulo sem atraso. */
  blocksOn: string | null;
  blockedAt: string | null;
  /** RN-INA-13: data de volta e dados da pausa em andamento; nulos sem pausa. */
  returnsOn?: string | null;
  pause?: { startsOn: string; mode: "NO_CHARGE" | "REDUCED"; amountCents: number | null; reason: string | null; reasonText: string | null } | null;
  startedAt: string;
  endedAt: string | null;
  canEdit: boolean;
  /** RN-MAT-18: instante do pedido de encerramento aberto ("Encerramento solicitado"). */
  closureRequestedAt: string | null;
}
/** Espelha DueDayPreview do OpenAPI: o que muda por modalidade ativa antes de confirmar o dia novo. */
export interface DueDayPreview {
  currentDueDay: number;
  dueDay: number;
  lines: { modalityRowId: string; modality: string; plan: string; currentDueOn: string; newDueOn: string; proratedDays: number; proratedCents: number; amountCents: number }[];
  totalCents: number;
}
export interface Enrollment {
  id: string | null;
  status: EnrollmentStatus;
  enrolledAt: string | null;
  reopenedAt: string | null;
  modalities: EnrollmentModality[];
}

// Espelha ModalityEndInput e EndPreview do OpenAPI (RF-MAT-03, RN-MAT-17).
export type EndReason = "CITY_CHANGE" | "FINANCIAL" | "SCHEDULE" | "INJURY" | "DISSATISFACTION" | "OTHER";
export interface OpenCharge {
  id: string;
  referenceMonth: string | null;
  dueOn: string;
  amountCents: number;
  status: ChargeSituation;
  /** RN-MAT-18: vencimento depois do pedido de encerramento; o servidor cancela ao encerrar. */
  afterRequest: boolean;
}
export interface ChargeDecision {
  chargeId: string;
  action: "KEEP" | "CANCEL";
  reason?: string;
  reasonText?: string;
}
export interface EndPreview {
  openCharges: OpenCharge[];
}

// Espelha StudentGraduationTimeline do OpenAPI (RF-GRA-04): por modalidade, da data mais recente para a mais antiga.
export interface GraduationTimelineItem {
  id: string;
  level: { id: string; name: string; color: string; secondaryColor?: string | null };
  degree: number;
  achievedOn: string | null;
  origin: boolean;
  hasProof: boolean;
  correction: boolean;
  corrected: boolean;
  reason: { code: string; text: string | null } | null;
  teacher: { id: string; name: string } | null;
  registeredBy: { id: string; name: string };
  note: string | null;
  createdAt: string;
}
export interface GraduationTimeline {
  canCorrect: boolean;
  modalities: { modality: { id: string; name: string }; items: GraduationTimelineItem[] }[];
}

// RF-MAT-06: cadastro rápido em grade (corpo e respostas de POST /students/quick-registration).
export type QuickRegistrationRow = {
  name?: string; birthDate?: string; phone?: string; email?: string; guardianName?: string; guardianPhone?: string;
  modalityId?: string; classId?: string; planId?: string; confirmDuplicate?: boolean; ageConfirmation?: AgeConfirmation;
};
export type QuickRegistrationInput = { unitId: string; dryRun?: boolean; rows: QuickRegistrationRow[] };
export type QuickRowCheck = { index: number; errors: { field: string; message: string }[]; duplicate?: { id: string; name: string; photoUrl: string | null }; duplicateOfRow?: number; ageWarning?: AgeConfirmation };
export type QuickRegistrationCheck = { rows: QuickRowCheck[] };
export type QuickRegistrationCreated = { created: number; students: { id: string; name: string }[] };

// RN-INA-13: a pausa e a conta da volta (espelham PausePreview, PauseChangePreview e ReturnLine do OpenAPI).
export interface PauseCharge {
  chargeId: string;
  modalityRowId: string;
  modality: string;
  periodStart: string;
  dueOn: string;
  amountCents: number;
}
export type PauseDecision = { chargeId: string; action: "KEEP" | "CANCEL" };
export type PauseMode = "NO_CHARGE" | "REDUCED";
/** A conta da volta de uma modalidade: o que será cobrado no dia {@code dueOn} pelos dias até {@code until}. */
export interface PauseReturnLine {
  modalityRowId: string;
  studentName: string;
  modality: string;
  outcome: "CHARGED" | "COVERED" | "FREE" | "NOT_CHARGED";
  fullMonth: boolean;
  days: number;
  until: string;
  amountCents: number;
  dueOn: string | null;
  nextDueOn: string;
}
export interface PauseStudentPreview {
  studentId: string;
  name: string;
  blocker: "NOT_ACTIVE" | "CLOSURE_REQUEST" | "AMOUNT_NOT_LOWER" | null;
  modalities: { modalityRowId: string; modality: string; monthlyCents: number }[];
  charges: PauseCharge[];
  returns: PauseReturnLine[];
}
export interface PausePreview {
  students: PauseStudentPreview[];
  canCancel: boolean;
}
export interface PauseChangePreview {
  charges: PauseCharge[];
  canCancel: boolean;
  back: PauseReturnLine;
}
export interface PausePreviewInput {
  studentIds: string[];
  modalityRowIds?: string[];
  returnsOn: string;
  mode: PauseMode;
  amountCents?: number;
}
