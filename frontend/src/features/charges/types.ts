import type { ChargePeriodFields } from "./chargePeriod";
// Espelha ChargeRow, ChargeList e ChargeSituation do OpenAPI (RF-COB-01). Nenhum campo de juros ou multa (RN-COB-07).
export type ChargeSituation = "PENDING" | "DUE_TODAY" | "OVERDUE" | "IN_REVIEW" | "PAID" | "PAID_LATE" | "CANCELED" | "RENEGOTIATED" | "REFUNDED";
export type ChargeType = "MONTHLY" | "ENROLLMENT_FEE" | "ONE_OFF" | "INSTALLMENT" | "READJUSTMENT_DIFF";
export type PaymentMethod = "PIX_MP" | "CREDIT_CARD" | "DEBIT_CARD" | "BOLETO" | "MP_BALANCE" | "PIX_KEY" | "CASH" | "CARD_MACHINE" | "TRANSFER";
export type ChargeQuick = "OVERDUE" | "DUE_TODAY" | "IN_REVIEW" | "PAID_MONTH";

export const SITUATIONS: ChargeSituation[] = ["PENDING", "DUE_TODAY", "OVERDUE", "IN_REVIEW", "PAID", "PAID_LATE", "CANCELED", "RENEGOTIATED", "REFUNDED"];
// Só o filtro Tipo: a diferença de reajuste fica de fora porque nada mais a cria (RN-PLA-05, RNF-57); a antiga segue em "Todas".
export const TYPES: ChargeType[] = ["MONTHLY", "ENROLLMENT_FEE", "ONE_OFF", "INSTALLMENT"];
export const QUICK: ChargeQuick[] = ["OVERDUE", "DUE_TODAY", "IN_REVIEW", "PAID_MONTH"];

export interface ChargeRow {
  id: string;
  student: { id: string; name: string; photoUrl: string | null };
  unit: { id: string; name: string };
  type: ChargeType;
  modality: { id: string; name: string } | null;
  referenceMonth: string | null;
  description: string | null;
  amountCents: number;
  dueOn: string;
  status: ChargeSituation;
  payment: { method: PaymentMethod; paidAt: string; amountCents: number } | null;
  /** Dias de atraso (data do fuso da unidade); nulo fora de OVERDUE. */
  daysLate: number | null;
  /** Conta que criou a cobrança; nulo quando o sistema a gerou (a tela escreve "Sistema"). */
  createdBy?: { id: string; name: string | null } | null;
}

export interface ChargeList {
  items: ChargeRow[];
  page: number;
  size: number;
  total: number;
  counts: { overdue: number; dueToday: number; inReview: number; paidMonth: number; all: number };
  // RN-ACE-32: sem a liberação de faturamento e sem filtro por aluno, `amountCents` e `paidCents` vêm nulos.
  totals: { count: number; amountCents: number | null; paidCents: number | null; openCents: number; overdueCents: number };
  /** Só na consulta por aluno (issue 112). */
  studentSummary?: StudentSummary;
}

export interface StudentSummary {
  open: { count: number; cents: number };
  overdue: { count: number; cents: number; days: number; oldestDueOn: string | null };
  paid: { count: number; cents: number; year: string };
  nextDue: { dueOn: string; count: number; cents: number } | null;
}

// Espelha ChargeDetail do OpenAPI (RF-COB-02). Valores em centavos; `reminders` é o histórico de lembretes (RF-COB-06).
export type StoredStatus = "OPEN" | "IN_REVIEW" | "PAID" | "CANCELED" | "RENEGOTIATED" | "REFUNDED";
export interface ChargeRef {
  id: string;
  type: ChargeType;
  referenceMonth: string | null;
  dueOn: string;
  amountCents: number;
  status: StoredStatus;
}
export interface ChargePayment {
  id: string;
  amountCents: number;
  method: PaymentMethod;
  origin: "MANAGEMENT" | "PORTAL" | "AUTO_DEBIT";
  paidAt: string;
  registeredBy: { id: string; name: string | null } | null;
  observation: string | null;
  status: "CONFIRMED" | "REFUNDED";
  /** Recibo vigente (RF-PAG-08): sufixo A, B… depois de cada estorno parcial; `canceled` no estorno total. */
  receipt: { number: number; code: string; suffix: string; canceled: boolean } | null;
  /** Soma dos estornos deste pagamento (o líquido é amountCents menos isto). */
  refundedCents: number;
}
// Espelha os itens de `ChargeDetail.refunds` (RF-PAG-08): estornos em ordem; `CHARGEBACK` vem do banco e `PROVIDER`, do provedor, os dois sem motivo nem pessoa.
export interface ChargeRefund {
  amountCents: number;
  kind: "TOTAL" | "PARTIAL";
  origin: "MANAGEMENT" | "CHARGEBACK" | "PROVIDER";
  reason: string | null;
  reasonText: string | null;
  refundedAt: string;
  refundedBy: { id: string; name: string | null } | null;
}
export interface RefundInput {
  key: string;
  kind: "TOTAL" | "PARTIAL";
  amountCents: number;
  reason?: string;
  reasonText?: string;
}
// `SMS`, `NO_PHONE` e `SMS_LIMIT` (aqui e em `lastReminder`) só existem em registro antigo; nada novo os grava (RNF-42).
export interface ChargeReminder {
  kind: "SCHEDULED" | "BLOCK_WARNING" | "MANUAL" | "CHARGE_CREATED";
  channel: "EMAIL" | "SMS" | "PORTAL";
  status: "SENT" | "SKIPPED";
  reason: "NO_ADDRESS" | "EMAIL_PROBLEM" | "NO_PHONE" | "SMS_LIMIT" | null;
  createdAt: string;
  sentBy: { id: string; name: string | null } | null;
}
export interface ChargeDetail {
  charge: ChargeRow;
  /** Data em que a cobrança foi gerada (fuso da unidade). */
  createdOn: string;
  toleranceDays: number;
  composition: {
    plan: { id: string; name: string } | null;
    planCents: number;
    benefitType: string | null;
    benefitCents: number;
    amountCents: number;
  } & ChargePeriodFields;
  payer: { id: string; name: string; kind: "STUDENT" | "GUARDIAN"; email: string | null };
  origin: ChargeRef | null;
  replacedBy: ChargeRef[];
  reason: string | null;
  reasonText: string | null;
  canceledAt: string | null;
  canceledBy: { id: string; name: string | null } | null;
  renegotiatedBy: { id: string; name: string | null } | null;
  renegotiatedAt: string | null;
  payments: ChargePayment[];
  refunds: ChargeRefund[];
  reminders: ChargeReminder[];
  actions: { cancel: boolean; renegotiate: boolean; registerPayment: boolean; refund: boolean };
}
export interface RenegotiateInput {
  chargeIds: string[];
  amountCents?: number;
  firstDueOn: string;
  installments: number;
  reason: string;
  reasonText?: string;
}

// Espelha GenerationPreview do OpenAPI (RF-COB-03). `adjustable`: só a próxima mensalidade a gerar da modalidade aceita cancelar.
export interface PreviewLine {
  studentId: string;
  student: string;
  modalityRowId: string;
  modality: string;
  unit: string;
  plan: string;
  discountCents: number;
  amountCents: number;
  dueOn: string;
  adjustable: boolean;
}
export interface PreviewDay {
  dueOn: string;
  generatesOn: string;
  count: number;
  totalCents: number;
  lines: PreviewLine[];
}
export interface PreviewSkipped {
  studentId: string;
  student: string;
  modality: string;
  unit: string;
  dueOn: string;
  reason: string;
}
export interface GenerationPreview {
  from: string;
  to: string;
  days: PreviewDay[];
  count: number;
  totalCents: number;
  /** Mensalidades já criadas, em aberto ou em análise, que vencem de `from` a `to`. */
  alreadyCreated: { count: number; totalCents: number };
  skipped: PreviewSkipped[];
}

// Espelha OneOffInput do OpenAPI (RN-COB-11).
export interface OneOffInput {
  requestId: string;
  unitId: string;
  description: string;
  amountCents: number;
  dueOn: string;
}
// Espelham OneOffBatchInput e OneOffBatchResult do OpenAPI (issue 1279): `classId` só quando o alvo é uma turma.
export interface OneOffBatchInput extends OneOffInput {
  classId?: string;
  studentIds: string[];
}
export interface OneOffBatchResult {
  created: number;
  totalCents: number;
}
// Espelha DailyReceipts do OpenAPI (RF-COB-08).
export interface DailyReceiptsPerson {
  id: string;
  name: string;
}
export interface DailyReceipts {
  from: string;
  to: string;
  /** Hoje e a criação da unidade, no fuso dela: limites do calendário (issue 652). */
  today: string;
  since: string;
  /** O que entrou, o que foi devolvido no período e o recebido (a diferença, que pode ser negativa). */
  totalCents: number;
  refundedCents: number;
  netCents: number;
  count: number;
  byMethod: { method: string; count: number; totalCents: number; refundedCents: number }[];
  byRegistrar: { registeredBy: DailyReceiptsPerson | null; count: number; totalCents: number; byMethod: { method: string; count: number; totalCents: number }[] }[];
}

// Espelha OverdueCharge, OverdueList e ReminderResults do OpenAPI (RF-COB-06). Valores em centavos.
export type ReminderOutcome = "SENT" | "NO_ADDRESS" | "EMAIL_PROBLEM" | "NOT_OPEN" | "RECENT";
export interface OverdueCharge {
  id: string;
  student: { id: string; name: string; photoUrl: string | null };
  unit: { id: string; name: string };
  type: ChargeType;
  referenceMonth: string | null;
  description: string | null;
  amountCents: number;
  dueOn: string;
  daysLate: number;
  daysToBlock: number | null;
  /** A modalidade da cobrança está bloqueada, por atraso ou pela gestão. */
  blocked: boolean;
  modalityRowId: string | null;
  modality: { id: string; name: string } | null;
  lastReminder: { at: string; channel: "EMAIL" | "SMS"; status: "SENT" | "SKIPPED"; reason: "NO_ADDRESS" | "EMAIL_PROBLEM" | "NO_PHONE" | "SMS_LIMIT" | null } | null;
  payer: { name: string; phone: string | null };
}
export type OverdueFaixa = "UP_TO_30" | "OVER_30";
export interface OverdueRange {
  count: number;
  amountCents: number;
}
export interface OverdueList {
  totalCents: number;
  /** Totais do filtro inteiro (unidade, busca e faixa). */
  totals: { count: number; amountCents: number; students: number; upTo30: OverdueRange; over30: OverdueRange };
  items: OverdueCharge[];
  page: number;
  size: number;
  total: number;
}
export interface ReminderResult {
  chargeId: string;
  result: ReminderOutcome;
}
