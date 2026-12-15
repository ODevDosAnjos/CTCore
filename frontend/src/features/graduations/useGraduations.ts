import { api } from "@/lib/api";
import type { Page, Query } from "@/components/query/QueryPage";

interface Choice {
  id: string;
  name: string;
}
export interface Belt {
  name: string;
  color: string;
  secondaryColor: string | null;
  degree: number;
}

// Espelha GraduationRow e GraduationOptions do OpenAPI (docs/openapi.yaml).
export interface GraduationRow {
  id: string;
  student: Choice;
  unit: Choice | null;
  modality: Choice;
  trainingClass: Choice | null;
  previous: Belt | null;
  current: Belt;
  achievedOn: string | null;
  registeredBy: string | null;
}
// Espelha GraduationContext do OpenAPI (RF-GRA-02).
export interface GraduationContext {
  studentId: string;
  name: string;
  birthDate: string;
  notifyDefault: boolean;
  modalities: (Choice & {
    today: string;
    current: { levelId: string; degree: number; achievedOn: string | null } | null;
    levels: (Choice & { color: string; secondaryColor: string | null; position: number; maxDegree: number; minAge: number | null; maxAge: number | null })[];
    teachers: Choice[];
  })[];
}
export interface GraduationOptions {
  modalities: (Choice & { levels: Choice[] })[];
  classes: (Choice & { modalityId: string })[];
}

// Query da tela (RNF-27) -> GET /graduations; a unidade vem da barra e o resumo do filtro inteiro vai em `counts`. Erro sobe com o status (403 vira "sem permissão").
export async function fetchGraduations(q: Query, unitId?: string): Promise<Page<GraduationRow>> {
  const p = new URLSearchParams({ page: String(q.pagina), size: String(q.tamanho), ...q.filtros });
  if (q.q) p.set("q", q.q);
  if (unitId) p.set("unitId", unitId);
  const data = await api<{ items: GraduationRow[]; total: number; summary: Record<string, number> }>(`/graduations?${p}`);
  return { rows: data.items, total: data.total, counts: data.summary };
}
