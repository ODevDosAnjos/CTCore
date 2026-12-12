import { useEffect, useState } from "react";
import type { Page, Query } from "@/components/query/QueryPage";
import { api } from "@/lib/api";
import type { PortalRequest, PortalRequestCounts } from "./types";

// Query da tela (RNF-27) -> GET /portal-requests. Sem `status` valem os abertos; o servidor ordena do mais antigo ao mais novo.
export async function fetchPortalRequests(q: Query, unitId?: string): Promise<Page<PortalRequest>> {
  const p = new URLSearchParams({ page: String(q.pagina), size: String(q.tamanho) });
  for (const [k, v] of Object.entries(q.filtros)) p.set(k, v);
  if (unitId) p.set("unitId", unitId);
  const data = await api<{ items: PortalRequest[]; total: number; counts: PortalRequestCounts }>(`/portal-requests?${p}`);
  return { rows: data.items, total: data.total, counts: data.counts };
}

// Aprovar só marca o pedido; a matrícula muda quando a gestão conclui o fluxo. Recusar exige mensagem.
export const approveRequest = (id: string, message: string) => api<PortalRequest>(`/portal-requests/${id}/approve`, { method: "POST", body: message ? { message } : {} });
export const refuseRequest = (id: string, reason: { reason?: string; reasonText?: string }) => api<PortalRequest>(`/portal-requests/${id}/refuse`, { method: "POST", body: reason });

// Unidades do alcance, para o filtro. Falha deixa a lista vazia.
export function useReachableUnits() {
  const [units, setUnits] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    let alive = true;
    api<{ units: { id: string; name: string }[] }>("/units/reachable").then(
      (v) => alive && setUnits(v.units),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, []);
  return units;
}
