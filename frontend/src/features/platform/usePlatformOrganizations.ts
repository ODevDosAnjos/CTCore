import { api } from "@/lib/api";
import type { Page, Query } from "@/components/query/QueryPage";

// Espelha PlatformOrganizationList do OpenAPI (RF-PNL-02); valores em centavos. Só o nome do Coordenador é dado de pessoa (RN-PNL-01).
export type PlatformRiskReason = "NO_ACCESS" | "OVERDUE" | "MERCADO_PAGO" | "STUDENTS_DROP";
export interface PlatformOrganizationRow {
  id: string;
  name: string;
  coordinatorName: string | null;
  city: string | null;
  units: number;
  /** Pessoas com vínculo de Administrador ativo, sem o Coordenador. */
  administrators: number;
  discount: { kind: "PERCENT" | "FIXED"; value: number } | null;
  invoiceCents: number | null;
  subscriptionStatus: string | null;
  courtesyUntil: string | null;
  paymentAccount: { state: "CONNECTED" | "DISCONNECTED" | "NOT_CONNECTED"; since: string | null };
  lastAccessAt: string | null;
  joinedAt: string;
  risk: { atRisk: boolean; reasons: PlatformRiskReason[] };
}
interface PlatformOrganizationList {
  items: PlatformOrganizationRow[];
  total: number;
  counts: { all: number; overdue: number; courtesy: number; noAccess: number; incomplete: number; atRisk: number };
}

// Query da tela (RNF-27) -> GET /platform/organizations. `ordem` é a coluna do endereço ("name", "-joinedAt"); sem ela vale o nome. Erro sobe com o status (403 vira "sem permissão").
export async function fetchPlatformOrganizations(q: Query): Promise<Page<PlatformOrganizationRow>> {
  const p = new URLSearchParams({ page: String(q.pagina), size: String(q.tamanho) });
  if (q.ordem) p.set("sort", `${q.ordem.replace(/^-/, "")},${q.ordem.startsWith("-") ? "desc" : "asc"}`);
  if (q.q) p.set("q", q.q);
  if (q.filtros.filter) p.set("filter", q.filtros.filter);
  const data = await api<PlatformOrganizationList>(`/platform/organizations?${p}`);
  return { rows: data.items, total: data.total, counts: data.counts };
}
