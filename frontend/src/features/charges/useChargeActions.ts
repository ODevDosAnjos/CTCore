import { useApiQuery } from "@/lib/useApiQuery";
import { api } from "@/lib/api";
import { useResource } from "@/features/students/useStudentRecord";
import type { ChargeDetail, ChargeList, ChargeRow, RefundInput, ReminderResult, RenegotiateInput } from "./types";

export const useChargeDetail = (id: string) => useResource<ChargeDetail>(`/charges/${id}`);
export const cancelCharge = (id: string, reason: { reason?: string; reasonText?: string }) => api<ChargeDetail>(`/charges/${id}/cancel`, { method: "POST", body: reason });
export const cancelCharges = (chargeIds: string[], reason: { reason?: string; reasonText?: string }) => api<{ canceled: number; alreadyCanceled: number }>("/charges/cancel", { method: "POST", body: { chargeIds, ...reason } });
// RF-PAG-08: estorno total ou parcial; a `key` é gerada ao abrir a janela e repetida nas novas tentativas (o servidor não estorna duas vezes).
export const refundCharge = (id: string, body: RefundInput) => api<ChargeDetail>(`/charges/${id}/refund`, { method: "POST", body });
export const renegotiateCharges = (body: RenegotiateInput) => api<ChargeRow[]>("/charges/renegotiate", { method: "POST", body });
// Uma página das cobranças de um aluno, com o resumo de todas (aba Financeiro e selo da ficha); `enabled` falso não faz pedido (Professor, D6).
// Ao trocar de página, a anterior fica na tela até a nova chegar.
export function useStudentCharges(studentId: string, enabled: boolean, page: number, size: number) {
  const q = useApiQuery<ChargeList>(enabled ? `/charges?studentId=${studentId}&page=${page}&size=${size}` : null, true);
  return { status: q.status === "loading" && q.last ? "ready" : q.status, data: q.data ?? q.last, reload: q.reload };
}
// As em atraso, para o aviso do cancelamento de matrícula: não dependem da página da aba Financeiro.
export const useStudentOverdue = (studentId: string, enabled: boolean) => useResource<ChargeList>(enabled ? `/charges?studentId=${studentId}&status=OVERDUE&size=100` : null);
// RF-COB-06: envia o lembrete por e-mail das cobranças e devolve o resultado de cada uma, na ordem do pedido.
export const sendReminders = (chargeIds: string[]) => api<{ results: ReminderResult[] }>("/charges/reminders", { method: "POST", body: { chargeIds } }).then((r) => r.results);
