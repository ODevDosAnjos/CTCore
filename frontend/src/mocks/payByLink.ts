// Link de pagamento sem login (RN-COB-21, issue 1290). Cada código de demonstração é uma situação; qualquer outro é o mesmo 404. O pagamento aprovado na
// página simulada deixa a cobrança de "link-aberto" paga até a próxima carga.
import type { PublicCharge } from "@/features/payments/PayByLinkPage";
import { openSimulatedCheckout } from "./simulator";

type Out = { status: number; body: object };
const fail = (status: number, code: string): Out => ({ status, body: { code, message: code, changed: false, fields: [], traceId: "mock" } });

const open: PublicCharge = {
  status: "OPEN",
  academyName: "Academia Alfa",
  studentFirstName: "Lia",
  reference: "Jiu-Jitsu · nov/2026",
  dueOn: "2026-11-10",
  amountCents: 12000,
  online: true,
  paymentUnderReview: false,
  pendingBoleto: null,
  paidAt: null,
  timezone: "America/Sao_Paulo",
  receipt: null,
};
const only = (status: "CLOSED" | "UNAVAILABLE"): PublicCharge => ({
  status, academyName: null, studentFirstName: null, reference: null, dueOn: null, amountCents: null, online: false, paymentUnderReview: false,
  pendingBoleto: null, paidAt: null, timezone: null, receipt: null,
});
const paid = (at: string): PublicCharge => ({ ...open, status: "PAID", online: false, paidAt: at, receipt: { number: 7, suffix: "", code: "ABCDEF0123456789" } });

let settledAt: string | null = null;
export function resetPayByLink() {
  settledAt = null;
}

function charge(code: string): PublicCharge | undefined {
  switch (code) {
    case "link-aberto": return settledAt ? paid(settledAt) : open;
    case "link-pago": return paid("2026-11-04T15:00:00Z");
    case "link-antigo": return only("CLOSED");
    case "link-indisponivel": return only("UNAVAILABLE");
    case "link-conferencia": return { ...open, status: "IN_REVIEW", online: false };
    case "link-sem-online": return { ...open, online: false };
    case "link-boleto": return { ...open, pendingBoleto: { dueOn: "2026-11-12" } };
    default: return undefined;
  }
}

export function payByLinkView(code: string): Out {
  const found = charge(code);
  return found ? { status: 200, body: found } : fail(404, "NOT_FOUND");
}

export function payByLinkStart(code: string): Out {
  const found = charge(code);
  if (!found) return fail(404, "NOT_FOUND");
  if (found.status === "UNAVAILABLE") return fail(503, "PAYMENT_UNAVAILABLE");
  if (found.status !== "OPEN") return fail(409, "CHARGE_NOT_PAYABLE");
  if (!found.online) return fail(422, "PAYMENT_ACCOUNT_NOT_CONNECTED");
  openSimulatedCheckout(
    { amountCents: found.amountCents!, methods: ["PIX", "CREDIT_CARD", "DEBIT_CARD", "BOLETO", "MP_BALANCE"], returnUrl: `/pagar/${code}?resultado=` },
    (payment) => {
      if (code === "link-aberto" && payment.status === "APPROVED") settledAt = new Date().toISOString();
    },
  );
  return { status: 201, body: { checkoutUrl: "/simulador/pagamento/demo", expiresAt: new Date(Date.now() + 15 * 60_000).toISOString() } };
}
