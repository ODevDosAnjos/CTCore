import type { PendingBoleto } from "@/features/portal/usePortalPayment";
import type { PaymentOutcome } from "@/features/portal/usePaymentReturn";
import { formatDate } from "@/lib/format";
import { useApiQuery } from "@/lib/useApiQuery";

// Espelha Subscription e SubscriptionInvoice do OpenAPI (docs/openapi.yaml). Os campos do Coordenador vêm nulos para o Administrador (RN-ASS-09).
export type SubscriptionStatus = "AWAITING_PAYMENT" | "ACTIVE" | "COURTESY" | "OVERDUE" | "READ_ONLY" | "SUSPENDED" | "CANCEL_SCHEDULED" | "CANCELED" | "CLOSED";
export type Seat = { unitId: string; unitName: string; adminName: string };
export type Billing = { holderName: string | null; holderDocument: string | null; billingEmail: string | null };
export type Forecast = { baseCents: number; seats: number; seatUnitCents: number; seatsCents: number; discountCents: number; totalCents: number; dueDate: string };
export type Discount = { kind: "PERCENT" | "FIXED"; value: number; cyclesLeft: number | null };
export interface SubscriptionView {
  status: SubscriptionStatus;
  notice: string | null;
  cycleStart: string | null;
  cycleEnd: string | null;
  seatsNow: number | null;
  seatsPeak: number | null;
  discount: Discount | null;
  nextInvoice: Forecast | null;
  courtesyUntil: string | null;
  exportUntil: string | null;
  seatList: Seat[] | null;
  exportDays: number | null;
  billing: Billing | null;
}
/** A visão completa do Coordenador; o Administrador (só situação e aviso) não passa por aqui (D8, D9). */
export type FullSubscription = SubscriptionView & { seatList: Seat[]; billing: Billing };
export const isFull = (v: SubscriptionView): v is FullSubscription => v.billing !== null && v.billing !== undefined && !!v.seatList;

export interface Invoice {
  id: string;
  cycleStart: string;
  cycleEnd: string;
  dueDate: string;
  baseCents: number;
  seats: number;
  seatUnitCents: number;
  seatsCents: number;
  discountCents: number;
  totalCents: number;
  status: "OPEN" | "PAID" | "REFUNDED";
  paidAt: string | null;
  paymentMethod: string | null;
  /** RN-PAG-07: boleto gerado e a vencer da fatura em aberto. */
  boleto?: PendingBoleto | null;
}

// Espelha SubscriptionPaymentAttempt do OpenAPI (issue 1005).
export interface InvoiceAttempt {
  id: string;
  invoiceId: string;
  status: "CREATED" | "APPROVED" | "REFUSED" | "EXPIRED";
  result: PaymentOutcome;
  amountCents: number;
  checkoutUrl: string | null;
  expiresAt: string | null;
  boleto: PendingBoleto | null;
  paidAt: string | null;
}

export const useSubscription = () => useApiQuery<SubscriptionView>("/subscription");
export const useInvoices = () => useApiQuery<Invoice[]>("/subscription/invoices");

/** O fim do ciclo é exclusivo: "até quando funciona" é o dia dele; a exportação vai `days` dias depois. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const period = (i: Invoice) => `${formatDate(i.cycleStart)} a ${formatDate(i.cycleEnd)}`;
