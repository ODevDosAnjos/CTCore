import { api } from "@/lib/api";
import type { PaymentProof, PaymentProofConfirmed } from "./types";

// GET /payment-proofs: só os pendentes, do mais antigo ao mais novo. A página e o total contam envios: o comprovante de várias cobranças chega junto (D7).
export function fetchPendingProofs(page: number, size: number, unitId?: string): Promise<{ items: PaymentProof[]; total: number }> {
  const p = new URLSearchParams({ page: String(page), size: String(size) });
  if (unitId) p.set("unitId", unitId);
  return api(`/payment-proofs?${p}`);
}

export const confirmProof = (id: string, sendReceipt: boolean) => api<PaymentProofConfirmed>(`/payment-proofs/${id}/confirm`, { method: "POST", body: { sendReceipt } });
export const refuseProof = (id: string, reason: { reason?: string; reasonText?: string }) => api<PaymentProof>(`/payment-proofs/${id}/refuse`, { method: "POST", body: reason });
