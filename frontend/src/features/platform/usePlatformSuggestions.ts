import type { Page, Query } from "@/components/query/QueryPage";
import { api } from "@/lib/api";

// Espelha PlatformSuggestion do OpenAPI (RF-PNL-13): a organização e nunca a pessoa que sugeriu (RN-PNL-01).
export interface PlatformSuggestionRow {
  id: string;
  organizationId: string;
  organizationName: string;
  area: string;
  text: string;
  status: string;
  createdAt: string;
}

// Query da tela (RNF-27) -> GET /platform/suggestions. Os filtros do endereço são `situacao` e `area`; erro sobe com o status (403 vira "sem permissão").
export async function fetchPlatformSuggestions(q: Query): Promise<Page<PlatformSuggestionRow>> {
  const p = new URLSearchParams({ page: String(q.pagina), size: String(q.tamanho) });
  if (q.filtros.situacao) p.set("status", q.filtros.situacao);
  if (q.filtros.area) p.set("area", q.filtros.area);
  const data = await api<{ items: PlatformSuggestionRow[]; total: number }>(`/platform/suggestions?${p}`);
  return { rows: data.items, total: data.total };
}

export const changeSuggestionStatus = (id: string, status: string) => api<void>(`/platform/suggestions/${id}/status`, { method: "PUT", body: { status } });
