import { notifyPaymentConnection } from "@/features/units/paymentConnectionEvents";
import type { PaymentAccountState } from "@/features/units/useUnitSettings";
import { api } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";

// Espelha PaymentAccountView do OpenAPI (RF-PAG-01). A referência da conta nunca chega ao navegador (RN-PAG-02).
export interface PaymentAccount {
  id: string;
  nickname: string;
  status: Extract<PaymentAccountState, "CONNECTED" | "DISCONNECTED" | "TOKEN_EXPIRED">;
  statusAt: string;
  connectedBy: string | null;
  isDefault: boolean;
  units: { id: string; name: string }[];
  pendingPayments: number;
}

// Só o Coordenador lê; o servidor responde 403 aos demais.
export function usePaymentAccounts() {
  const q = useApiQuery<PaymentAccount[]>("/payment-accounts");
  const status = q.status === "ready" ? "ready" : q.status === "forbidden" ? "forbidden" : q.status === "loading" || q.status === "idle" ? "loading" : "error";
  // Depois de cada mudança a lista é lida de novo e a faixa vermelha da moldura também.
  const after = async (request: Promise<unknown>) => {
    await request;
    await q.refresh();
    notifyPaymentConnection();
  };
  return {
    status,
    accounts: q.data ?? [],
    retry: q.reload,
    connect: (nickname: string) => after(api("/payment-accounts", { method: "POST", body: { nickname } })),
    reconnect: (id: string) => after(api(`/payment-accounts/${id}/connection`, { method: "POST" })),
    disconnect: (id: string, reauthToken: string) => after(api(`/payment-accounts/${id}/connection`, { method: "DELETE", headers: { "X-Reauth-Token": reauthToken } })),
    makeDefault: (id: string) => after(api(`/payment-accounts/${id}/default`, { method: "PUT" })),
  } as const;
}
