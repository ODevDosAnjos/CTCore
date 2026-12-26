import { useMemo } from "react";
import { api } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";
import type { Page, Query } from "@/components/query/QueryPage";

interface Choice {
  id: string;
  name: string;
}

// RN-PLA-02: de 1x a 6x por semana (segunda a sábado); nulo é livre.
export type PlanFrequency = 1 | 2 | 3 | 4 | 5 | 6 | null;

// Espelha PlanRow do OpenAPI (docs/openapi.yaml). Frequência semanal nula é livre; só informa.
export interface PlanRow {
  id: string;
  unit: Choice;
  modality: Choice;
  ageRange: Choice | null;
  // Gerado pelo servidor (RN-PLA-07).
  name: string;
  valueCents: number;
  weeklyFrequency: PlanFrequency;
  validOtherUnits: boolean;
  studentsUsing: number;
  status: "ACTIVE" | "INACTIVE";
}

// Query da tela (RNF-27) -> GET /plans; erro sobe com o status (403 vira "sem permissão").
export async function fetchPlans(q: Query, unitId?: string): Promise<Page<PlanRow>> {
  const p = new URLSearchParams({ page: String(q.pagina), size: String(q.tamanho) });
  if (q.q) p.set("q", q.q);
  if (unitId) p.set("unitId", unitId);
  for (const [k, v] of Object.entries(q.filtros)) p.set(k, v);
  const data = await api<{ items: PlanRow[]; total: number }>(`/plans?${p}`);
  return { rows: data.items, total: data.total };
}

// Modalidades ativas para a pílula de filtro da tela de planos; falha deixa a lista vazia.
const NO_CHOICES: Choice[] = [];
export function usePlanModalities() {
  const m = useApiQuery<(Choice & { active: boolean })[]>("/modalities").data;
  return useMemo(() => m?.filter((x) => x.active) ?? NO_CHOICES, [m]);
}

// Opções das pílulas de filtro (modalidades ativas e unidades do alcance). Falha deixa as opções vazias.
const NO_UNITS: Choice[] = [];
export function usePlanFilterOptions() {
  const modalities = usePlanModalities();
  const units = useApiQuery<{ units: Choice[] }>("/units/reachable").data?.units ?? NO_UNITS;
  return useMemo(() => ({ modalities, units }), [modalities, units]);
}

// Espelha PlanDetail do OpenAPI (RN-PLA-06): o plano com a última alteração, quem desativou e o histórico de valor (mais novo primeiro).
export interface PlanDetail extends PlanRow {
  lastChange: { at: string; by: string | null } | null;
  deactivation: { at: string; by: string | null } | null;
  valueHistory: { startsOn: string; valueCents: number; changedBy: string | null }[];
}
export const fetchPlanDetail = (id: string) => api<PlanDetail>(`/plans/${id}`);

// Detalhe do plano; só carrega com id. 403 vira "sem permissão".
export function usePlanDetail(id: string | undefined) {
  const q = useApiQuery<PlanDetail>(id ? `/plans/${id}` : null);
  return {
    status: q.status === "notFound" ? "error" : q.status,
    detail: q.data,
    retry: q.reload,
  } as const;
}

// Espelham PlanInput, PlanOptions e PlanValueImpact do OpenAPI (RF-PLA-03).
export interface PlanInput {
  unitId?: string;
  modalityId?: string;
  ageRangeId: string | null;
  valueCents: number;
  weeklyFrequency: PlanFrequency;
  validOtherUnits: boolean;
  unpaidCharges?: "KEEP" | "ADJUST";
  paidFutureDifference?: boolean;
}
export interface PlanOptions {
  crossUnitTraining: "plan" | "allowed" | "denied";
  // classDays: dias distintos de segunda a sábado com turma ativa da modalidade na unidade; limite da frequência (RN-PLA-02).
  units: { id: string; name: string; modalities: (Choice & { classDays: number })[] }[];
  ageRanges: Choice[];
}
export interface PlanValueImpact {
  studentsAffected: number;
  effectiveFrom: "NEXT_CHARGE";
  unpaidCharges: number;
  paidFutureCharges: number;
}

export const createPlan = (input: PlanInput) => api<PlanRow>("/plans", { method: "POST", body: input });
export const updatePlan = (id: string, input: PlanInput) => api<PlanRow>(`/plans/${id}`, { method: "PUT", body: input });
export const deactivatePlan = (id: string) => api<PlanRow>(`/plans/${id}/deactivate`, { method: "POST" });
export const activatePlan = (id: string) => api<PlanRow>(`/plans/${id}/activate`, { method: "POST" });
export const fetchValueImpact = (id: string, valueCents: number) => api<PlanValueImpact>(`/plans/${id}/value-impact?valueCents=${valueCents}`);

// Opções da janela; só carregam com a janela aberta. 403 vira "sem permissão".
export function usePlanOptions(enabled: boolean) {
  const q = useApiQuery<PlanOptions>(enabled ? "/plans/options" : null);
  return {
    status: q.status === "idle" ? "loading" : q.status === "notFound" ? "error" : q.status,
    options: q.data,
    retry: q.reload,
  } as const;
}

// Impacto de mudar o valor; refeito a cada valor válido (RN-PLA-04). Enquanto o número novo carrega, o último dado fica na tela (R12).
export function usePlanImpact(planId: string | undefined, cents: number | null) {
  const q = useApiQuery<PlanValueImpact>(planId && cents !== null ? `/plans/${planId}/value-impact?valueCents=${cents}` : null, true);
  return { status: q.status === "idle" ? "idle" : q.status === "ready" ? "ready" : q.status === "loading" ? "loading" : "error", impact: q.last } as const;
}
