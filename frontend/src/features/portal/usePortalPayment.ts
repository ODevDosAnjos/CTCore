import { useEffect, useState } from "react";
import { useResource } from "@/features/students/useStudentRecord";
import { api, ApiError } from "@/lib/api";

// Espelham PaymentOptions, PaymentStarted e PortalChargeLink do OpenAPI (RF-PAG-02, RN-COB-21). O total vem do servidor, sem taxa (RN-PAG-05).
export type PaymentMethod = "PIX" | "CREDIT_CARD" | "DEBIT_CARD";
export interface PaymentOptions {
  online: boolean;
  unit: { id: string; name: string };
  totalCents: number;
  methods: PaymentMethod[];
  charges: { chargeId: string; studentId: string; studentName: string; referenceLabel: string; dueOn: string; amountCents: number }[];
}
export interface PaymentStarted {
  id: string;
  status: "CREATED" | "APPROVED" | "REFUSED" | "EXPIRED" | "REFUNDED" | "DISPUTED";
  method: PaymentMethod;
  amountCents: number;
  /** Pix (issue 99): código copia e cola e fim da validade de 30 min (RN-PAG-06); nulos no cartão. */
  pixCode: string | null;
  expiresAt: string | null;
  /** RF-PAG-06 (issue 102): data e hora do pagamento e fuso da unidade, só na aprovada; nulos nas demais. */
  paidAt: string | null;
  timezone: string | null;
  /** Recibo de cada cobrança baixada pela tentativa, na ordem da referência; vazia fora da aprovada. */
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

/**
 * `id`: a chave de idempotência, gerada ao abrir a janela; repetir devolve a mesma tentativa (D2). O corpo não leva valor. `cardToken` (issue 100, RN-PAG-08):
 * só o código de uso único do formulário do cartão; número, validade e código de segurança nunca vão ao servidor.
 */
export const startPayment = (id: string, chargeIds: string[], method: PaymentMethod, cardToken?: string) =>
  api<PaymentStarted>("/portal/payments", { method: "POST", body: { id, chargeIds, method, cardToken } });

/** Situação da cobrança do link "Pagar agora" dos e-mails (RN-COB-21). */
export const usePortalChargeLink = (chargeId: string | null) => useResource<PortalChargeLink>(chargeId ? `/portal/charges/${encodeURIComponent(chargeId)}` : null);

/** Intervalo da consulta da situação do Pix (issue 99, D5). */
export const PAYMENT_POLL_MS = 5_000;

/**
 * Situação da tentativa (RF-PAG-03, RN-PAG-06): consulta a cada 5 s só com `active` e até a situação deixar de ser Criada; erro numa consulta não muda nada
 * e a seguinte tenta de novo.
 * A situação vem só do servidor, atualizado pelo provedor (RN-PAG-10).
 */
export function usePaymentStatus(id: string, active: boolean) {
  const [seen, setSeen] = useState<PaymentStarted>();
  const current = seen?.id === id ? seen : undefined;
  const polling = active && (!current || current.status === "CREATED");
  useEffect(() => {
    if (!polling) return;
    let alive = true;
    const timer = setInterval(() => {
      api<PaymentStarted>(`/portal/payments/${encodeURIComponent(id)}`).then(
        (v) => alive && setSeen(v),
        () => undefined,
      );
    }, PAYMENT_POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [id, polling]);
  return current;
}
