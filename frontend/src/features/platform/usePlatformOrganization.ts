import type { GettingStartedStep } from "@/features/home/GettingStartedCard";
import { useApiQuery } from "@/lib/useApiQuery";
import type { PlatformOrganizationRow } from "./usePlatformOrganizations";

// Espelha PlatformOrganizationDetail do OpenAPI (RF-PNL-03); valores em centavos. Só os nomes do Coordenador e dos Administradores são dado de pessoa (RN-PNL-01).
export type PaymentAccountState = "CONNECTED" | "DISCONNECTED" | "NOT_CONNECTED";
export interface PlatformOrganizationDetail {
  organization: PlatformOrganizationRow;
  document: { kind: "CNPJ" | "CPF"; masked: string } | null;
  units: { name: string; city: string | null; active: boolean; paymentAccount: { state: PaymentAccountState; since: string | null }; administrators: string[] }[];
  people: { accountId: string; name: string | null; role: "COORDINATOR" | "ADMINISTRATOR"; status: "ACTIVE" | "PENDING"; lastAccessAt: string | null; units: string[]; seats: number }[];
  subscription: {
    status: string;
    cycleStart: string;
    cycleEnd: string;
    courtesyUntil: string | null;
    cancelRequestedAt: string | null;
    suspendedAt: string | null;
    seatsNow: number;
    seatsPeak: number | null;
    invoiceCents: number | null;
  } | null;
  activeDiscount: { id: string; kind: "PERCENT" | "FIXED"; value: number; cyclesUsed: number; cyclesTotal: number | null; source: "PANEL" | "COUPON" } | null;
  coupon: { code: string; kind: "PERCENT" | "FIXED"; value: number; cyclesTotal: number | null } | null;
  invoices: {
    cycleStart: string;
    cycleEnd: string;
    dueDate: string;
    baseCents: number;
    seats: number;
    discountCents: number;
    totalCents: number;
    status: "OPEN" | "PAID" | "REFUNDED";
    paidAt: string | null;
    paymentMethod: "PIX" | "CREDIT_CARD" | "DEBIT_CARD" | "BOLETO" | "MP_BALANCE" | null;
  }[];
  /** Primeiros passos (RF-CAD-05). */
  gettingStarted: GettingStartedStep[];
  features: string[];
  /** Recursos que a equipe liga e desliga por organização (RF-PNL-04). */
  featureCatalog: string[];
}

// 403 vira "sem permissão" e 404 "organização não encontrada" (o servidor é a barreira).
export function usePlatformOrganization(id: string) {
  const q = useApiQuery<PlatformOrganizationDetail>(`/platform/organizations/${id}`);
  return { ...q, status: q.status === "idle" ? ("loading" as const) : q.status };
}
