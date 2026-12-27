import type { PaymentOutcome } from "@/features/portal/usePaymentReturn";
import type { PendingBoleto } from "@/features/portal/usePortalPayment";
import { useCallback, useEffect, useState } from "react";
import { ApiError, api } from "@/lib/api";

// RF-CAD-01: rotas públicas do cadastro (sem sessão). O documento do cupom vai no corpo, nunca na URL.
export interface SignupOptions {
  modalities: { id: string; name: string }[];
  sources: string[];
}

export interface CouponVerdict {
  valid: boolean;
  kind?: "PERCENT" | "FIXED" | null;
  value?: number | null;
  cyclesTotal?: number | null;
  reason?: "NOT_FOUND" | "INACTIVE" | "EXPIRED" | "EXHAUSTED" | "ALREADY_USED" | null;
}

export interface SignupBody {
  academyName: string;
  document: string;
  responsibleName: string;
  email: string;
  phone: string;
  password: string;
  studentsRange?: string;
  modalityIds: string[];
  city: string;
  uf: string;
  source: string;
  couponCode?: string;
  confirmDuplicate?: boolean;
  challengeToken?: string;
}

export const checkCoupon = (code: string, document: string) =>
  api<CouponVerdict>("/public/signup/coupon-check", { method: "POST", body: { code, document } });

export const sendSignup = (body: SignupBody) => api<{ signupId: string }>("/public/signup", { method: "POST", body });

/** Opções do formulário; `reload` tenta de novo depois de uma falha. */
export function useSignupOptions() {
  const [state, setState] = useState<{ status: "loading" | "error" | "ready"; options?: SignupOptions }>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    api<SignupOptions>("/public/signup/options")
      .then((options) => alive && setState({ status: "ready", options }))
      .catch(() => alive && setState({ status: "error" }));
    return () => {
      alive = false;
    };
  }, [attempt]);
  const reload = useCallback(() => {
    setState({ status: "loading" });
    setAttempt((n) => n + 1);
  }, []);
  return { ...state, reload };
}

// RF-CAD-02: confirmação do e-mail do cadastro. O código do link vai no corpo, nunca na URL da API.
export interface SignupEmailStatus {
  confirmed: boolean;
  emailMasked: string;
  /** Segundos até o reenvio valer (0: já vale). */
  resendWaitSeconds: number;
  resendsLeft: number;
}

export const confirmSignupEmail = (code: string) => api<{ signupId: string }>("/public/signup/email/confirm", { method: "POST", body: { code } });

export const resendSignupEmail = (signupId: string) => api<void>(`/public/signup/${signupId}/email/resend`, { method: "POST" });

export const SIGNUP_EMAIL_POLL_MS = 5000;

/** Estado da confirmação, consultado a cada poucos segundos até confirmar (D7); `refresh` consulta na hora. */
export function useSignupEmailStatus(signupId: string) {
  const [state, setState] = useState<{ status: "loading" | "error" | "gone" | "ready"; data?: SignupEmailStatus }>({ status: "loading" });
  const settled = state.data?.confirmed || state.status === "gone";
  const refresh = useCallback(async () => {
    try {
      const data = await api<SignupEmailStatus>(`/public/signup/${signupId}/email-status`);
      setState({ status: "ready", data });
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setState({ status: "gone" });
      else setState((s) => (s.data ? s : { status: "error" }));
    }
  }, [signupId]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial do estado da confirmação
    void refresh();
  }, [refresh]);
  useEffect(() => {
    if (settled) return;
    const timer = setInterval(() => void refresh(), SIGNUP_EMAIL_POLL_MS);
    return () => clearInterval(timer);
  }, [settled, refresh]);
  const retry = useCallback(() => {
    setState({ status: "loading" });
    void refresh();
  }, [refresh]);
  return { ...state, refresh, retry };
}

// RF-CAD-03: primeira fatura, aceite e pagamento do cadastro. Só o servidor calcula o valor; a chave de idempotência nasce a cada tentativa.
export interface FirstInvoice {
  /** AWAITING: falta pagar; PENDING: link em aberto ou boleto a vencer; ACTIVE: a organização já foi criada. */
  state: "AWAITING" | "PENDING" | "ACTIVE";
  baseCents: number;
  discount: { kind: "PERCENT" | "FIXED"; value: number; cyclesTotal: number | null; cents: number } | null;
  totalCents: number;
  /** RN-CAD-08: por que o cupom do cadastro não vale mais; nulo quando vale ou não há. */
  couponReason: "EXHAUSTED" | "ALREADY_USED" | null;
  documents: { kind: "TERMS" | "DPA" | "PRIVACY"; version: number }[];
  /** O que a volta da página mostra; nulo antes da primeira tentativa. */
  result: PaymentOutcome | null;
  checkoutUrl: string | null;
  boleto: PendingBoleto | null;
}

export interface PaymentResult {
  status: "PAID" | "PENDING" | "REFUSED";
  checkoutUrl: string | null;
}

export type PaymentBody = { accepted: Record<"TERMS" | "DPA" | "PRIVACY", boolean>; versions: Record<"TERMS" | "DPA" | "PRIVACY", number>; confirmDuplicate?: boolean };

export const payFirstInvoice = (signupId: string, body: PaymentBody, key: string) =>
  api<PaymentResult>(`/public/signup/${signupId}/payment`, { method: "POST", body, headers: { "Idempotency-Key": key } });

export const FIRST_INVOICE_POLL_MS = 5000;

/** A fatura do cadastro; com pagamento pendente consulta a cada poucos segundos (D8), e `refresh` consulta na hora. */
export function useFirstInvoice(signupId: string) {
  const [state, setState] = useState<{ status: "loading" | "error" | "gone" | "emailPending" | "ready"; data?: FirstInvoice }>({ status: "loading" });
  const pending = state.data?.state === "PENDING";
  const refresh = useCallback(async () => {
    try {
      const data = await api<FirstInvoice>(`/public/signup/${signupId}/first-invoice`);
      setState({ status: "ready", data });
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setState({ status: "gone" });
      else if (e instanceof ApiError && e.code === "SIGNUP_EMAIL_PENDING") setState({ status: "emailPending" });
      else setState((s) => (s.data ? s : { status: "error" }));
    }
  }, [signupId]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial da fatura
    void refresh();
  }, [refresh]);
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => void refresh(), FIRST_INVOICE_POLL_MS);
    return () => clearInterval(timer);
  }, [pending, refresh]);
  const retry = useCallback(() => {
    setState({ status: "loading" });
    void refresh();
  }, [refresh]);
  return { ...state, refresh, retry };
}
