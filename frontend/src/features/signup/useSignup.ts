import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";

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
  const [state, setState] = useState<{ status: "loading" | "error" | "ready"; data?: SignupEmailStatus }>({ status: "loading" });
  const confirmed = state.data?.confirmed;
  const refresh = useCallback(async () => {
    try {
      const data = await api<SignupEmailStatus>(`/public/signup/${signupId}/email-status`);
      setState({ status: "ready", data });
    } catch {
      setState((s) => (s.data ? s : { status: "error" }));
    }
  }, [signupId]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial do estado da confirmação
    void refresh();
  }, [refresh]);
  useEffect(() => {
    if (confirmed) return;
    const timer = setInterval(() => void refresh(), SIGNUP_EMAIL_POLL_MS);
    return () => clearInterval(timer);
  }, [confirmed, refresh]);
  const retry = useCallback(() => {
    setState({ status: "loading" });
    void refresh();
  }, [refresh]);
  return { ...state, refresh, retry };
}
