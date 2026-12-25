import { HttpResponse } from "msw";
import type { SimulatedCheckout } from "@/features/simulator/SimulatedCheckoutPage";
import type { Route } from "./handlers";

// Issue 1005: imita as rotas da página simulada. O link "demo" é o de partida; outro id responde 404, como no servidor.
const initial = (): SimulatedCheckout => ({
  amountCents: 18000,
  methods: ["PIX", "CREDIT_CARD", "DEBIT_CARD", "BOLETO", "MP_BALANCE"],
  open: true,
  returnUrl: "/portal/financeiro?pagamento=00000000-0000-0000-0000-000000001005&resultado=",
  payments: [],
});
let checkout = initial();
let made = 0;
type Payment = SimulatedCheckout["payments"][number];
let onPayment: ((payment: Payment) => void) | undefined;

/** O link "demo" passa a cobrar o que o mock do portal, da assinatura ou do cadastro pediu; `changed` recebe cada pagamento mexido na página. */
export function openSimulatedCheckout(of: Pick<SimulatedCheckout, "amountCents" | "methods" | "returnUrl">, changed: (payment: Payment) => void) {
  checkout = { ...of, open: true, payments: [] };
  onPayment = changed;
}

export function resetSimulator() {
  checkout = initial();
  made = 0;
  onPayment = undefined;
}

const notFound = () => HttpResponse.json({ code: "NOT_FOUND", message: "m", changed: false, fields: [], traceId: "mock" }, { status: 404 });

export const simulatorRoutes: Route[] = [
  { method: "get", path: "/simulator/checkouts/{id}", resolver: ({ params }) => (params.id === "demo" ? HttpResponse.json(checkout) : notFound()) },
  {
    method: "post",
    path: "/simulator/checkouts/{id}/actions",
    resolver: async ({ params, request }) => {
      if (params.id !== "demo") return notFound();
      const { action, method, paymentId, amountCents } = (await request.json()) as { action: string; method?: SimulatedCheckout["methods"][number]; paymentId?: string; amountCents?: number };
      const paid = checkout.payments.find((p) => p.id === paymentId);
      if (paid) {
        if (action === "APPROVE" || action === "RESOLVE_RECEIVER") paid.status = "APPROVED";
        if (action === "DISPUTE") paid.status = "DISPUTED";
        if (action === "RESOLVE_PAYER") paid.status = "CHARGED_BACK";
        if (action === "REFUND") {
          paid.refundedCents += amountCents ?? paid.amountCents - paid.refundedCents;
          if (paid.refundedCents >= paid.amountCents) paid.status = "REFUNDED";
        }
      } else {
        const boleto = action === "BOLETO";
        checkout.payments.push({
          id: `sim-${++made}`,
          method: boleto ? "BOLETO" : (method ?? "PIX"),
          status: boleto ? "PENDING" : action === "REFUSE" ? "REFUSED" : "APPROVED",
          amountCents: checkout.amountCents,
          refundedCents: 0,
          boletoDueOn: boleto ? "2026-12-11" : null,
        });
      }
      const changed = paid ?? checkout.payments.at(-1);
      if (changed) onPayment?.(changed);
      return HttpResponse.json(checkout);
    },
  },
];
