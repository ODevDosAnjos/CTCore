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
