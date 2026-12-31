import { useEffect, useState } from "react";
import { useResource } from "@/features/students/useStudentRecord";
import type { ReturnLine } from "@/features/payments/ReturnNotice";
import { api, ApiError } from "@/lib/api";

// Espelham PaymentOptions, PaymentStarted e PortalChargeLink do OpenAPI (RF-PAG-02, RN-COB-21). O total vem do servidor, sem taxa (RN-PAG-05).
export type PaymentMethod = "PIX" | "CREDIT_CARD" | "DEBIT_CARD" | "BOLETO" | "MP_BALANCE";
export interface PendingBoleto {
  dueOn: string;
  /** Nulo quando `outdated`: uma cobrança dele mudou e ele não quita mais (RN-PAG-07). */
  url: string | null;
  outdated: boolean;
}
export interface PaymentOptions {
  online: boolean;
  unit: { id: string; name: string };
  totalCents: number;
  pendingBoleto: PendingBoleto | null;
  /** RN-INA-05: as modalidades bloqueadas que o pagamento traz de volta. */
  returns: ReturnLine[];
  charges: { chargeId: string; studentId: string; studentName: string; referenceLabel: string; dueOn: string; amountCents: number; /** RN-PAG-19: há pagamento desta cobrança em conferência. */ paymentUnderReview: boolean }[];
}
export interface PaymentStarted {
  id: string;
  status: "CREATED" | "APPROVED" | "REFUSED" | "EXPIRED" | "REFUNDED" | "DISPUTED" | "CHARGED_BACK" | "CANCELED";
  /** `UNDER_REVIEW`: entrou e não deu baixa, no todo ou em parte; `REFUNDED`: voltou a quem pagou. */
  result: "PAID" | "WAITING" | "NOT_COMPLETED" | "UNDER_REVIEW" | "REFUNDED";
  /** Meio escolhido na página do provedor; nulo antes da confirmação. */
  method: PaymentMethod | null;
  amountCents: number;
  /** Página do provedor e fim do link (15 min, RN-PAG-06). */
  checkoutUrl: string | null;
  expiresAt: string | null;
  boleto: PendingBoleto | null;
  /** RF-PAG-06 (issue 102): data e hora do pagamento e fuso da unidade, só com baixa desta tentativa; nulos nas demais. */
  paidAt: string | null;
  timezone: string | null;
  /** Recibo de cada cobrança baixada pela tentativa, na ordem da referência; vazia sem baixa. */
  receipts: { chargeId: string; reference: string; number: number; code: string; suffix: string }[];
}
export interface PortalChargeLink {
  id: string;
  studentId: string;
  status: "OPEN" | "IN_REVIEW" | "PAID" | "CLOSED";
  canPay: boolean;
  receipt: { number: number; code: string; suffix: string } | null;
}

export type PaymentOptionsState =
  | { status: "loading" }
  | { status: "ready"; data: PaymentOptions }
  | { status: "badSelection" | "notPayable" | "forbidden" | "notFound" | "error" };

// Opções do pagamento das cobranças escolhidas; 422 é seleção inválida e 409, cobrança que deixou de estar aberta.
export function usePaymentOptions(chargeIds: string[]) {
  const [tick, setTick] = useState(0);
  const [done, setDone] = useState<{ key: string; state: PaymentOptionsState }>();
  const ids = chargeIds.join(",");
  const key = `${ids}|${tick}`;
  useEffect(() => {
    let alive = true;
    api<PaymentOptions>(`/portal/payments/options?ids=${ids}`).then(
      (data) => alive && setDone({ key, state: { status: "ready", data } }),
      (e) => {
        const status = e instanceof ApiError ? e.status : 0;
        const state = status === 422 ? "badSelection" : status === 409 ? "notPayable" : status === 403 ? "forbidden" : status === 404 ? "notFound" : "error";
        if (alive) setDone({ key, state: { status: state } });
      },
    );
    return () => {
      alive = false;
    };
  }, [ids, key]);
  const state: PaymentOptionsState = done?.key === key ? done.state : { status: "loading" };
  return { state, reload: () => setTick((n) => n + 1) };
}

/** `id`: a chave de idempotência, gerada ao abrir a janela; repetir devolve a mesma tentativa (D2). O corpo não leva valor nem meio. */
export const startPayment = (id: string, chargeIds: string[]) => api<PaymentStarted>("/portal/payments", { method: "POST", body: { id, chargeIds } });

/** Situação da cobrança do link "Pagar agora" dos e-mails (RN-COB-21). */
export const usePortalChargeLink = (chargeId: string | null) => useResource<PortalChargeLink>(chargeId ? `/portal/charges/${encodeURIComponent(chargeId)}` : null);
