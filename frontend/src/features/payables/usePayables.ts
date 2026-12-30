import { api } from "@/lib/api";
import type { Page, Query } from "@/components/query/QueryPage";
import { monthRange } from "./payableFormat";
import type { Payable, PayableInput, PayableView } from "./types";

const STATUS: Record<Exclude<PayableView, "ALL">, string> = { PAYABLE: "PAYABLE", OVERDUE: "OVERDUE", PAID: "PAID" };

// Query da tela (RNF-27) -> GET /payables. A aba (`view`) vira `status`; "Pagas" leva o mês corrente da unidade em `paidFrom` e `paidTo`;
// o período da barra (`from` e `to`) é o do vencimento. `counts` leva as abas e `totalCents` o total do filtro inteiro (R5).
export async function fetchPayables(q: Query, unitId?: string, now?: () => Date): Promise<Page<Payable>> {
  const p = new URLSearchParams({ page: String(q.pagina), size: String(q.tamanho) });
  const { view = "PAYABLE", from, to, ...rest } = q.filtros;
  for (const [k, v] of Object.entries(rest)) if (v) p.set(k, v);
  if (from) p.set("dueFrom", from);
  if (to) p.set("dueTo", to);
  if (view !== "ALL") p.set("status", STATUS[view as Exclude<PayableView, "ALL">] ?? "PAYABLE");
  if (view === "PAID") {
    const [first, last] = monthRange(now);
    p.set("paidFrom", first);
    p.set("paidTo", last);
  }
  if (unitId) p.set("unitId", unitId);
  const data = await api<{ items: Payable[]; total: number; counts: Record<string, number>; totalCents: number }>(`/payables?${p}`);
  return { rows: data.items, total: data.total, counts: { ...data.counts, totalCents: data.totalCents } };
}

const post = <T>(path: string, body?: unknown) => api<T>(path, { method: "POST", body });

export const createPayable = (body: PayableInput) => post<Payable>("/payables", body);
export const updatePayable = (id: string, body: PayableInput) => api<Payable>(`/payables/${id}`, { method: "PUT", body });
export const confirmAmount = (id: string, amountCents: number) => post<Payable>(`/payables/${id}/confirm-amount`, { amountCents });
export const cancelPayable = (id: string, body: { reason?: string; reasonText?: string }) => post<Payable>(`/payables/${id}/cancel`, body);
export const stopRecurrence = (id: string) => post<Payable>(`/payables/${id}/stop-recurrence`);
export const undoPayment = (id: string, body: { paidAt: string | null; reason?: string; reasonText?: string }) => post<Payable>(`/payables/${id}/undo-payment`, body);
/** Multipart: `paidOn`, `method` e, se houver, `file` (comprovante). */
export function payPayable(id: string, body: { paidOn: string; method: string; file?: File }) {
  const form = new FormData();
  form.set("paidOn", body.paidOn);
  form.set("method", body.method);
  if (body.file) form.set("file", body.file);
  return post<Payable>(`/payables/${id}/pay`, form);
}
