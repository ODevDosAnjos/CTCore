import type { Page, Query } from "@/components/query/QueryPage";
import { api } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";
import type { PortalRequest, PortalRequestCounts } from "./types";

// Query da tela (RNF-27) -> GET /portal-requests. Sem `status` valem os abertos; o servidor ordena do mais antigo ao mais novo.
export async function fetchPortalRequests(q: Query, unitId?: string): Promise<Page<PortalRequest>> {
  const p = new URLSearchParams({ page: String(q.pagina), size: String(q.tamanho) });
  for (const [k, v] of Object.entries(q.filtros)) p.set(k, v);
  if (unitId) p.set("unitId", unitId);
  const data = await api<{ items: PortalRequest[]; total: number; counts: PortalRequestCounts }>(`/portal-requests?${p}`);
  return { rows: data.items, total: data.total, counts: data.counts };
}

// Aprovar não tem rota: o pedido fica Aprovado quando a troca ou a matrícula é aplicada (portalRequestId). Recusar exige o motivo da lista.
export const refuseRequest = (id: string, reason: { reason?: string; reasonText?: string }) => api<PortalRequest>(`/portal-requests/${id}/refuse`, { method: "POST", body: reason });

export const refuseRequests = (requestIds: string[], reason: { reason?: string; reasonText?: string }) => api<{ refused: number }>("/portal-requests/refuse", { method: "POST", body: { requestIds, ...reason } });

// Unidades do alcance, para o filtro. Falha deixa a lista vazia.
const NO_UNITS: { id: string; name: string }[] = [];
export function useReachableUnits() {
  return useApiQuery<{ units: { id: string; name: string }[] }>("/units/reachable").data?.units ?? NO_UNITS;
}
