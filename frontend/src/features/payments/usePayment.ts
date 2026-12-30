import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "@/components/ui/toast";
import { api, apiBlob } from "@/lib/api";

// Espelham PaymentInput e Payment do OpenAPI (RN-COB-12, #71, #75). Valores em centavos.
export type PaymentMethod = "CASH" | "PIX_KEY" | "CARD_MACHINE" | "TRANSFER";
export const PAYMENT_METHODS: PaymentMethod[] = ["CASH", "PIX_KEY", "CARD_MACHINE", "TRANSFER"];
export type ReceiptEmail = "SENT" | "NO_ADDRESS" | "NOT_REQUESTED" | "FAILED";
export interface PaymentReceipt {
  chargeId: string;
  receipt: { number: number; code: string };
  receiptEmail?: ReceiptEmail;
}
export interface PaymentInput {
  method: PaymentMethod;
  paidAt?: string;
  observation?: string;
  amountCents: number;
  sendReceipt: boolean;
}

export const registerPayment = (chargeId: string, input: PaymentInput) => api<PaymentReceipt>(`/charges/${chargeId}/payments`, { method: "POST", body: input });

// Espelham PaymentBatchInput e PaymentBatchResult do OpenAPI (issue 1279): o valor conferido vai com cada cobrança.
export interface PaymentBatchInput {
  requestId: string;
  method: PaymentMethod;
  paidAt?: string;
  observation?: string;
  sendReceipt: boolean;
  items: { chargeId: string; amountCents: number }[];
}
export interface PaymentBatchResult {
  paid: number;
  totalCents: number;
  receipts: { queued: number; withoutAddress: number };
}
export const registerPayments = (input: PaymentBatchInput) => api<PaymentBatchResult>("/charges/payments", { method: "POST", body: input });

/** O dia de hoje ou o de `d` no calendário do navegador (AAAA-MM-DD). */
export const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** `paidAt` do dia escolhido: omitido quando é hoje (o servidor usa o agora); outro dia vai ao meio-dia local. */
export const paidAtFor = (day: string, today: string) => (day === today ? {} : { paidAt: new Date(`${day}T12:00:00`).toISOString() });

/** Número do recibo como a tela mostra: 4 dígitos e, depois de estorno parcial, o sufixo (0153-A, RF-PAG-08). */
export const receiptNumber = (number: number, suffix = "") => `${String(number).padStart(4, "0")}${suffix ? `-${suffix}` : ""}`;

/** Endereço do PDF do recibo para o link público (RN-COB-16): sem sessão, não expira, CPF mascarado. */
export const receiptPdfUrl = (code: string) => `/api/v1/public/receipts/${encodeURIComponent(code)}/pdf`;

/** Baixa o PDF do recibo com sessão (RN-COB-16, CPF completo; gestão) como o arquivo `fileName`; falha lança ApiError e nada é baixado (D4 da issue 652). */
export async function downloadReceipt(code: string, fileName: string) {
  const pdf = await apiBlob(`/receipts/${encodeURIComponent(code)}/pdf`);
  const url = URL.createObjectURL(pdf);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

/** "Baixar recibo": baixa o PDF e, se falhar, avisa; `busy` é o código do recibo que está baixando. */
export function useReceiptDownload() {
  const { t } = useTranslation();
  const toast = useToast();
  const [busy, setBusy] = useState<string>();
  async function download(code: string, number: number | string) {
    setBusy(code);
    try {
      await downloadReceipt(code, t("payments.receiptFile", { number }));
    } catch {
      toast.error(t("payments.receiptFailed"));
    } finally {
      setBusy(undefined);
    }
  }
  return { download, busy };
}
