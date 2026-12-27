import { documentVersion } from "./platformDocuments";
import { HttpResponse } from "msw";
import { isValidCpfOrCnpj, isValidPhone, normalizePhone, onlyDigits } from "@/components/fields/masks";
import { isStrongPassword } from "@/features/auth/PasswordRules";
import type { Route } from "./handlers";
import { openSimulatedCheckout } from "./simulator";

// RF-CAD-01: cadastro público da organização. Cenários pelo valor digitado:
// cupons BEMVINDO10 (válido), FIXO (válido, valor fixo), INATIVO, VENCIDO, ESGOTADO, USADO (ALREADY_USED); outro código é NOT_FOUND.
// CNPJ 11.222.333/0001-81 já tem cadastro (409 até confirmDuplicate); e-mail limite@exemplo.test dá 429; erro@exemplo.test dá 500; senha Senha1234 é vazada.
export const SIGNUP_MODALITIES = [
  { id: "00000000-0000-0000-0000-0000000005a1", name: "Boxe" },
  { id: "00000000-0000-0000-0000-0000000005a2", name: "Jiu-Jitsu" },
  { id: "00000000-0000-0000-0000-0000000005a3", name: "Muay Thai" },
];
export const SIGNUP_SOURCES = ["INDICATION", "INSTAGRAM", "GOOGLE", "EVENT", "OTHER"];
export const DUPLICATE_DOCUMENT = "11222333000181";

const error = (status: number, code: string, fields: { field: string; message: string }[] = []) =>
  HttpResponse.json({ code, message: "m", changed: false, fields, traceId: "mock" }, { status });

const COUPONS: Record<string, { kind: "PERCENT" | "FIXED"; value: number; cyclesTotal: number | null } | "INACTIVE" | "EXPIRED" | "EXHAUSTED" | "ALREADY_USED"> = {
  BEMVINDO10: { kind: "PERCENT", value: 10, cyclesTotal: 3 },
  FIXO: { kind: "FIXED", value: 5000, cyclesTotal: 1 },
  INATIVO: "INACTIVE",
  VENCIDO: "EXPIRED",
  ESGOTADO: "EXHAUSTED",
  USADO: "ALREADY_USED",
};

export function couponVerdict(code: string) {
  const found = COUPONS[code.trim().toUpperCase()];
  if (!found) return { valid: false, reason: "NOT_FOUND" };
  return typeof found === "string" ? { valid: false, reason: found } : { valid: true, ...found };
}

type Body = Record<string, unknown> & { couponCode?: string; confirmDuplicate?: boolean };

export const signupRoutes: Route[] = [
  { method: "get", path: "/public/signup/options", resolver: () => HttpResponse.json({ modalities: SIGNUP_MODALITIES, sources: SIGNUP_SOURCES }) },
  {
    method: "post",
    path: "/public/signup/coupon-check",
    resolver: async ({ request }) => {
      const { code } = (await request.json()) as { code?: string };
      if (!code?.trim()) return error(400, "VALIDATION_ERROR", [{ field: "code", message: "obrigatório" }]);
      return HttpResponse.json(couponVerdict(code));
    },
  },
  {
    method: "post",
    path: "/public/signup",
    resolver: async ({ request }) => {
      const b = (await request.json().catch(() => null)) as Body | null;
      if (!b) return error(400, "MALFORMED_REQUEST");
      if (b.email === "limite@exemplo.test") return error(429, "TOO_MANY_REQUESTS");
      if (b.email === "erro@exemplo.test") return error(500, "INTERNAL_ERROR");
      if (b.email === "robo@exemplo.test") return error(400, "CHALLENGE_FAILED");
      const fields: { field: string; message: string }[] = [];
      const text = (k: string) => typeof b[k] === "string" && (b[k] as string).trim() !== "";
      for (const k of ["academyName", "responsibleName", "city", "source", "uf"]) if (!text(k)) fields.push({ field: k, message: "obrigatório" });
      if (!isValidCpfOrCnpj(String(b.document ?? ""))) fields.push({ field: "document", message: "CPF ou CNPJ inválido" });
      if (!isValidPhone(String(b.phone ?? "")) || normalizePhone(String(b.phone ?? "")).length !== 11) fields.push({ field: "phone", message: "celular inválido" });
      if (!Array.isArray(b.modalityIds) || b.modalityIds.length === 0) fields.push({ field: "modalityIds", message: "escolha ao menos uma modalidade" });
      if (fields.length) return error(400, "VALIDATION_ERROR", fields);
      const password = String(b.password ?? "");
      if (!isStrongPassword(password)) return error(400, "PASSWORD_WEAK");
      if (password === "Senha1234") return error(400, "PASSWORD_LEAKED");
      if (onlyDigits(String(b.document)) === DUPLICATE_DOCUMENT && !b.confirmDuplicate) return error(409, "SIGNUP_DOCUMENT_EXISTS");
      if (b.couponCode) {
        const verdict = couponVerdict(b.couponCode);
        if (!verdict.valid) return error(422, "COUPON_INVALID", [{ field: "couponCode", message: String(verdict.reason) }]);
      }
      return HttpResponse.json({ signupId: SIGNUP_ID }, { status: 201 });
    },
  },
];

// RF-CAD-02: confirmação do e-mail. O estado vive no módulo (um cadastro só); `resetSignupEmailMock` volta ao início.
// Link: "valido" confirma; "vencido" traz o cadastro para reenviar (e responde 200 se o e-mail já foi confirmado); "limite" dá 429; "erro" dá 500; qualquer outro código é CONFIRMATION_INVALID.
// A consulta confirma sozinha depois de `confirmAfterPolls` consultas (padrão: nunca). O reenvio começa liberado (tela estável no teste visual); depois de cada reenvio espera 60 s
// (5 s a menos por consulta) e o 4º dá 429.
export const SIGNUP_ID = "00000000-0000-0000-0000-0000000005b1";
export const signupEmailMock = { confirmed: false, polls: 0, resends: 0, confirmAfterPolls: Infinity };
export function resetSignupEmailMock() {
  Object.assign(signupEmailMock, { confirmed: false, polls: 0, resends: 0, confirmAfterPolls: Infinity });
}
const resendWait = () => (signupEmailMock.resends >= 3 ? 3600 : signupEmailMock.resends === 0 ? 0 : Math.max(0, 60 - signupEmailMock.polls * 5));
const known = (id: string) => id === SIGNUP_ID;

signupRoutes.push(
  {
    method: "get",
    path: "/public/signup/{signupId}/email-status",
    resolver: ({ params }) => {
      if (!known(String(params.signupId))) return error(404, "NOT_FOUND");
      signupEmailMock.polls++;
      if (signupEmailMock.polls >= signupEmailMock.confirmAfterPolls) signupEmailMock.confirmed = true;
      return HttpResponse.json({ confirmed: signupEmailMock.confirmed, emailMasked: "m***@exemplo.test", resendWaitSeconds: resendWait(), resendsLeft: 3 - signupEmailMock.resends });
    },
  },
  {
    method: "post",
    path: "/public/signup/{signupId}/email/resend",
    resolver: ({ params }) => {
      if (!known(String(params.signupId))) return error(404, "NOT_FOUND");
      const wait = resendWait();
      if (wait > 0) return error(429, "TOO_MANY_REQUESTS", [{ field: "retryAfterSeconds", message: String(wait) }]);
      signupEmailMock.resends++;
      signupEmailMock.polls = 0;
      return new HttpResponse(null, { status: 204 });
    },
  },
  {
    method: "post",
    path: "/public/signup/email/confirm",
    resolver: async ({ request }) => {
      const { code } = (await request.json().catch(() => ({}))) as { code?: string };
      if (code === "limite") return error(429, "TOO_MANY_REQUESTS");
      if (code === "erro") return error(500, "INTERNAL_ERROR");
      if (code === "vencido" && !signupEmailMock.confirmed) return error(400, "CONFIRMATION_INVALID", [{ field: "signupId", message: SIGNUP_ID }]);
      if (code !== "valido" && code !== "vencido") return error(400, "CONFIRMATION_INVALID");
      signupEmailMock.confirmed = true;
      return HttpResponse.json({ signupId: SIGNUP_ID });
    },
  },
);

// RF-CAD-03: primeira fatura e pagamento. Cenários pelo id do cadastro: SIGNUP_ID (sem cupom, R$ 150,00), COUPON (cupom de 20% por 3 ciclos), FREE (cupom de 100%),
// EMAIL_PENDING (409), ERROR (500); qualquer outro id é 404. O pagamento leva à página simulada: aprovar ativa a organização, recusar e gerar boleto
// mudam o resultado da fatura. `duplicate`: o "Pagar" dá 409 até a confirmação (RN-CAD-02); `couponLost`: o cupom caiu depois de a tela abrir, e o "Pagar" dá 422 até a
// consulta mostrar o motivo em `couponReason` (RN-CAD-08). O estado vive no módulo; `resetFirstInvoiceMock` volta ao início.
export const FIRST_INVOICE_IDS = {
  coupon: "00000000-0000-0000-0000-0000000005b2",
  free: "00000000-0000-0000-0000-0000000005b3",
  emailPending: "00000000-0000-0000-0000-0000000005b4",
  error: "00000000-0000-0000-0000-0000000005b6",
};
type CouponLoss = "EXHAUSTED" | "ALREADY_USED" | null;
type Result = "PAID" | "WAITING" | "NOT_COMPLETED" | null;
export const firstInvoiceMock = { activated: false, payments: 0, result: null as Result, boleto: null as { dueOn: string; url: string; outdated: boolean } | null, duplicate: false, couponLost: null as CouponLoss, couponReason: null as CouponLoss };
export function resetFirstInvoiceMock() {
  Object.assign(firstInvoiceMock, { activated: false, payments: 0, result: null, boleto: null, duplicate: false, couponLost: null, couponReason: null });
}

const BASE = 15000;
const documents = () => (["TERMS", "DPA", "PRIVACY"] as const).map((kind) => ({ kind, version: documentVersion(kind) }));
const preview = (id: string) => {
  const discount =
    firstInvoiceMock.couponReason ? null : id === FIRST_INVOICE_IDS.coupon ? { kind: "PERCENT", value: 20, cyclesTotal: 3, cents: 3000 } : id === FIRST_INVOICE_IDS.free ? { kind: "PERCENT", value: 100, cyclesTotal: 1, cents: BASE } : null;
  const total = BASE - (discount?.cents ?? 0);
  return { baseCents: BASE, discount, totalCents: total, couponReason: firstInvoiceMock.couponReason, documents: documents() };
};
const reachable = (id: string) => {
  if (id === FIRST_INVOICE_IDS.error) return error(500, "INTERNAL_ERROR");
  if (id === FIRST_INVOICE_IDS.emailPending) return error(409, "SIGNUP_EMAIL_PENDING");
  if (id !== SIGNUP_ID && id !== FIRST_INVOICE_IDS.coupon && id !== FIRST_INVOICE_IDS.free) return error(404, "NOT_FOUND");
  return null;
};

signupRoutes.push(
  {
    method: "get",
    path: "/public/signup/{signupId}/first-invoice",
    resolver: ({ params }) => {
      const id = String(params.signupId);
      const blocked = reachable(id);
      if (blocked) return blocked;
      firstInvoiceMock.couponReason = firstInvoiceMock.couponLost;
      const pending = firstInvoiceMock.result === "WAITING";
      const state = firstInvoiceMock.activated ? "ACTIVE" : pending ? "PENDING" : "AWAITING";
      return HttpResponse.json({ ...preview(id), state, result: firstInvoiceMock.result, checkoutUrl: pending ? "/simulador/pagamento/demo" : null, boleto: firstInvoiceMock.boleto });
    },
  },
  {
    method: "post",
    path: "/public/signup/{signupId}/payment",
    resolver: async ({ params, request }) => {
      const id = String(params.signupId);
      const blocked = reachable(id);
      if (blocked) return blocked;
      const b = (await request.json().catch(() => ({}))) as { accepted?: Record<string, boolean>; versions?: Record<string, number>; confirmDuplicate?: boolean };
      const fields: { field: string; message: string }[] = [];
      if (!request.headers.get("Idempotency-Key")) fields.push({ field: "Idempotency-Key", message: "obrigatório" });
      for (const k of ["TERMS", "DPA", "PRIVACY"]) if (b.accepted?.[k] !== true) fields.push({ field: `accepted.${k}`, message: "obrigatório" });
      if (fields.length) return error(400, "VALIDATION_ERROR", fields);
      if (firstInvoiceMock.activated) return HttpResponse.json({ status: "PAID", checkoutUrl: null });
      if (firstInvoiceMock.duplicate && !b.confirmDuplicate) return error(409, "SIGNUP_DOCUMENT_EXISTS");
      firstInvoiceMock.duplicate = false;
      if (firstInvoiceMock.couponLost !== firstInvoiceMock.couponReason) return error(422, "COUPON_INVALID", [{ field: "couponCode", message: String(firstInvoiceMock.couponLost) }]);
      if (documents().some((d) => b.versions?.[d.kind] !== d.version)) return error(409, "TERMS_VERSION_CONFLICT");
      firstInvoiceMock.payments++;
      const total = preview(id).totalCents;
      if (total === 0) {
        firstInvoiceMock.activated = true;
        return HttpResponse.json({ status: "PAID", checkoutUrl: null });
      }
      firstInvoiceMock.result = "WAITING";
      openSimulatedCheckout({ amountCents: total, methods: ["PIX", "CREDIT_CARD", "DEBIT_CARD", "BOLETO", "MP_BALANCE"], returnUrl: `/cadastro/aceite/${id}?retorno=` }, (payment) => {
        if (payment.status === "APPROVED") Object.assign(firstInvoiceMock, { activated: true, result: "PAID", boleto: null });
        else if (payment.status === "REFUSED") firstInvoiceMock.result = "NOT_COMPLETED";
        else if (payment.status === "PENDING" && payment.boletoDueOn) Object.assign(firstInvoiceMock, { result: "WAITING", boleto: { dueOn: payment.boletoDueOn, url: "/simulador/pagamento/demo", outdated: false } });
      });
      return HttpResponse.json({ status: "PENDING", checkoutUrl: "/simulador/pagamento/demo" });
    },
  },
);
