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
  pendingPayments: number;
}

// Só o Coordenador lê; o servidor responde 403 aos demais.
export function usePaymentAccounts() {
  const q = useApiQuery<PaymentAccount[]>("/payment-accounts");
  const key = useApiQuery<{ enabled: boolean }>("/payment-accounts/online-payment");
  const failed = [q.status, key.status].find((s) => s !== "ready" && s !== "loading" && s !== "idle");
  const status = failed === "forbidden" ? "forbidden" : failed ? "error" : q.status === "ready" && key.status === "ready" ? "ready" : "loading";
  // Depois de cada mudança a conta e a chave são lidas de novo e a faixa vermelha da moldura também.
  const after = async (request: Promise<unknown>) => {
    await request;
    await Promise.all([q.refresh(), key.refresh()]);
    notifyPaymentConnection();
  };
  return {
    status,
    account: q.data?.[0],
    online: key.data?.enabled ?? true,
    retry: () => {
      q.reload();
      key.reload();
    },
    connect: () => after(api("/payment-accounts", { method: "POST" })),
    reconnect: (id: string) => after(api(`/payment-accounts/${id}/connection`, { method: "POST" })),
    disconnect: (id: string, reauthToken: string) => after(api(`/payment-accounts/${id}/connection`, { method: "DELETE", headers: { "X-Reauth-Token": reauthToken } })),
    setOnline: (enabled: boolean) => after(api("/payment-accounts/online-payment", { method: "PUT", body: { enabled } })),
  } as const;
}
