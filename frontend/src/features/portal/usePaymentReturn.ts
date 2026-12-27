import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { PendingBoleto } from "./usePortalPayment";

/** Os dois últimos só vêm no portal (issue 1187). */
export type PaymentOutcome = "PAID" | "WAITING" | "NOT_COMPLETED" | "UNDER_REVIEW" | "REFUNDED";
/** O que a volta da página precisa saber de uma tentativa (portal e assinatura). */
export interface ReturnedAttempt {
  status: string;
  result: PaymentOutcome;
  checkoutUrl: string | null;
  expiresAt: string | null;
  boleto: PendingBoleto | null;
}
export type ReturnPhase = "confirming" | "paid" | "waiting" | "failed";

export const PAYMENT_POLL_MS = 5_000;
export const PAYMENT_SLOW_MS = 60_000;

/**
 * Issue 1005 (R14, D5): a situação vem do servidor. O `resultado` do endereço só muda o texto (falha ou abandono viram "Não concluído" enquanto o servidor
 * não confirmar nada), nunca o estado. Sem resposta em 60 s ou com boleto a vencer, "Ainda não confirmado".
 */
export function useReturnPhase(result: PaymentOutcome | null | undefined, boleto: boolean, resultado: string | null): ReturnPhase {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), PAYMENT_SLOW_MS);
    return () => clearTimeout(timer);
  }, []);
  // Dinheiro que entrou, com ou sem baixa, ou que já voltou: quem desenha é a tela, e não há o que tentar de novo.
  if (result === "PAID" || result === "UNDER_REVIEW" || result === "REFUNDED") return "paid";
  if (result === "NOT_COMPLETED" || (!boleto && (resultado === "falha" || resultado === "abandono"))) return "failed";
  return boleto || slow ? "waiting" : "confirming";
}

/** A tentativa, lida ao abrir e a cada 5 s enquanto espera; erro numa consulta não apaga o que já se sabe. */
export function usePaymentAttempt<T extends ReturnedAttempt>(path: string) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<number>();
  const [tick, setTick] = useState(0);
  const polling = !data || data.result === "WAITING";
  useEffect(() => {
    if (!polling) return;
    let alive = true;
    const read = () =>
      api<T>(path).then(
        (v) => alive && (setData(v), setError(undefined)),
        (e) => alive && setError(e instanceof ApiError ? e.status : 0),
      );
    void read();
    const timer = setInterval(() => void read(), PAYMENT_POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [path, polling, tick]);
  return { data, error: data ? undefined : error, retry: () => (setError(undefined), setTick((n) => n + 1)) };
}
