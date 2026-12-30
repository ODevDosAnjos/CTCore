// Espelha Payable, PayableList e os enums do OpenAPI (docs/openapi.yaml, RF-CPG-01).
export const PAYABLE_CATEGORIES = ["RENT", "ENERGY", "WATER", "INTERNET_PHONE", "PROPERTY_TAX", "TEACHER_PAY", "MATERIAL_EQUIPMENT", "CLEANING_MAINTENANCE", "OTHER"] as const;
export type PayableCategory = (typeof PAYABLE_CATEGORIES)[number];
export const PAYABLE_METHODS = ["PIX", "TRANSFER", "CASH", "CARD", "BOLETO", "OTHER"] as const;
export type PayableMethod = (typeof PAYABLE_METHODS)[number];
export const PAYABLE_KINDS = ["FIXED", "VARIABLE", "ONE_TIME"] as const;
export type PayableKind = (typeof PAYABLE_KINDS)[number];
export type PayableStatus = "PAYABLE" | "OVERDUE" | "PAID" | "CANCELED";

export interface Payable {
  id: string;
  unitId: string;
  unitName: string;
  description: string;
  category: PayableCategory;
  categoryText: string | null;
  teacherId: string | null;
  teacherName: string | null;
  /** Nulo na variável ainda sem valor confirmado. */
  amountCents: number | null;
  /** Valor da conta anterior da cadeia, só na variável gerada sem valor. */
  referenceAmountCents: number | null;
  dueOn: string;
  status: PayableStatus;
  kind: PayableKind;
  observation: string | null;
  recurrenceId: string | null;
  recurrenceActive: boolean;
  paidOn: string | null;
  method: PayableMethod | null;
  /** URL assinada e temporária do comprovante do pagamento que vale. */
  receiptUrl: string | null;
  paidBy: string | null;
  /** Volta ao servidor como veio, para desfazer (RN-CPG-07). */
  paidAt: string | null;
  cancelReason: string | null;
  cancelReasonText: string | null;
  canceledBy: string | null;
  canceledAt: string | null;
  createdBy: string | null;
  createdAt: string;
}

/** Um pagamento desfeito, como era quando foi registrado (PayableUndonePayment). */
export interface UndonePayment {
  id: string;
  amountCents: number;
  paidOn: string;
  method: PayableMethod;
  receiptUrl: string | null;
  paidBy: string | null;
  paidAt: string | null;
  reason: string;
  reasonText: string | null;
  undoneBy: string | null;
  undoneAt: string;
}

/** GET /payables/{id}: a conta e os pagamentos desfeitos, do mais novo para o mais antigo. */
export type PayableDetail = Payable & { undonePayments: UndonePayment[] };

/** Abas da tela: a situação do servidor (D2); "Pagas" só traz as pagas no mês corrente da unidade. */
export type PayableView = "PAYABLE" | "OVERDUE" | "PAID" | "ALL";
export const PAYABLE_VIEWS: PayableView[] = ["PAYABLE", "OVERDUE", "PAID", "ALL"];

/** Corpo de POST e PUT /payables (PayableInput). */
export interface PayableInput {
  unitId?: string;
  kind: PayableKind;
  description: string;
  category: PayableCategory;
  categoryText?: string;
  teacherId?: string;
  amountCents: number | null;
  dueOn: string;
  observation?: string;
}

/** Valor máximo de uma conta, em centavos (R$ 1.000.000,00; o servidor confere). */
export const MAX_PAYABLE_CENTS = 100_000_000;

// Espelha PayableSummary, PayableMonthTotals e PayableSummaryCategory do OpenAPI (RF-CPG-03). Valores em centavos; meses em AAAA-MM.
export interface SummaryCategory {
  category: PayableCategory;
  totalCents: number;
  count: number;
}

export interface MonthTotals {
  month: string;
  receivedCents: number;
  refundedCents: number;
  receivedCount: number;
  paidCents: number;
  paidCount: number;
  paidByCategory: SummaryCategory[];
  /** Recebido menos pago; pode ser negativo. */
  resultCents: number;
  toPayCents: number;
  toPayCount: number;
  /** Variáveis em aberto sem valor: ficam fora de `toPayCents`. */
  toConfirmCount: number;
}

export interface PayableSummary {
  month: string;
  currentMonth: string;
  since: string;
  unitId: string | null;
  current: MonthTotals;
  /** Nulo quando o mês anterior é anterior à criação da unidade. */
  previous: MonthTotals | null;
}
