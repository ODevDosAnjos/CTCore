import { api } from "@/lib/api";
import type { Page, Query } from "@/components/query/QueryPage";

export { usePlanModalities as useBenefitModalities } from "@/features/plans/usePlans";

interface Choice {
  id: string;
  name: string;
}

// Espelha BenefitRow do OpenAPI (docs/openapi.yaml). `value`: percentual inteiro em PERCENT, centavos em AMOUNT.
export interface BenefitRow {
  id: string;
  student: Choice;
  unit: Choice;
  modality: Choice;
  plan: Choice;
  /** Modalidade da matrícula (para a prévia da edição). */
  modalityRowId: string;
  type: "PERCENT" | "AMOUNT";
  value: number;
  reason: string | null;
  reasonText: string | null;
  grantedBy: string | null;
  validUntil: string | null;
  status: "ACTIVE" | "EXPIRED" | "ENDED";
  monthlyValueCents: number;
  planValueCents: number;
  /** Mês (AAAA-MM) da primeira cobrança ainda não gerada: a partir dele o encerramento vale. */
  nextChargeMonth: string;
}

/** Abas da tela: ativos e encerrados (encerrado ou vencido). */
export type BenefitView = "ACTIVE" | "CLOSED" | "ALL";
export const BENEFIT_VIEWS: BenefitView[] = ["ACTIVE", "CLOSED", "ALL"];

// Query da tela (RNF-27) -> GET /benefits; a aba (`view`) vira status e a unidade vem da barra. `counts` leva as abas; erro sobe com o status (403 vira "sem permissão").
export async function fetchBenefits(q: Query, unitId?: string): Promise<Page<BenefitRow>> {
  const p = new URLSearchParams({ page: String(q.pagina), size: String(q.tamanho) });
  if (q.q) p.set("q", q.q);
  for (const [k, v] of Object.entries(q.filtros)) {
    if (k !== "view") p.set(k, v);
  }
  const view = q.filtros.view ?? "ACTIVE";
  // "Todos" (ALL) não manda situação: a rota devolve ativos, vencidos e encerrados; sem o parâmetro na tela vale o padrão (ativos).
  if (view !== "ALL") p.set("status", view === "CLOSED" ? "CLOSED" : "ACTIVE");
  if (unitId) p.set("unitId", unitId);
  const data = await api<{ items: BenefitRow[]; total: number; counts: { active: number; closed: number } }>(`/benefits?${p}`);
  return { rows: data.items, total: data.total, counts: data.counts };
}
