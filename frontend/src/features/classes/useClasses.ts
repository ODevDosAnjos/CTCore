import { useMemo } from "react";
import { api } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";
import type { Page, Query } from "@/components/query/QueryPage";

interface Choice {
  id: string;
  name: string;
}

// RN-MOD-05: estilo da modalidade ou nível ou público; a lista e o rótulo vêm do servidor.
export interface ClassChoice {
  code: string;
  name: string;
}

// Espelha ClassRow do OpenAPI (docs/openapi.yaml). Link do grupo e contato nunca vêm na lista.
export interface TrainingClass {
  id: string;
  name: string;
  unit: Choice;
  modality: Choice;
  ageRange: { id: string; name: string; minAge: number; maxAge: number | null } | null;
  style: ClassChoice | null;
  level: ClassChoice | null;
  schedule: { weekday: number; startsAt: string; endsAt: string }[];
  head: Choice;
  assistants: Choice[];
  activeStudents: number;
  status: "ACTIVE" | "INACTIVE";
  // RN-PRO-05: turma ativa com o titular inativo; `head` continua com o nome dele.
  withoutActiveHead: boolean;
}

// Query da tela (RNF-27) -> GET /classes. A ordem "name" ou "-name" vira sort=name,asc|desc; erro sobe com o status (403 vira "sem permissão").
export async function fetchClasses(q: Query): Promise<Page<TrainingClass> & { counts: { active: number; inactive: number } }> {
  const p = new URLSearchParams({ page: String(q.pagina), size: String(q.tamanho) });
  if (q.q) p.set("q", q.q);
  if (q.ordem) p.set("sort", q.ordem.startsWith("-") ? "name,desc" : "name,asc");
  for (const [k, v] of Object.entries(q.filtros)) p.set(k, v);
  const data = await api<{ items: TrainingClass[]; total: number; counts: { active: number; inactive: number } }>(`/classes?${p}`);
  return { rows: data.items, total: data.total, counts: data.counts };
}

// Opções dos filtros. Falha deixa a opção vazia; a lista de turmas segue.
const NO_CHOICES: Choice[] = [];
export function useClassFilterOptions() {
  const m = useApiQuery<(Choice & { active: boolean })[]>("/modalities").data;
  const t = useApiQuery<{ items: Choice[] }>("/teachers?size=100").data;
  const a = useApiQuery<{ items: Choice[] }>("/age-ranges").data;
  return useMemo(() => ({ modalities: m?.filter((x) => x.active) ?? NO_CHOICES, teachers: t?.items ?? NO_CHOICES, ageRanges: a?.items ?? NO_CHOICES }), [m, t, a]);
}

// Espelha ClassDetail do OpenAPI (RF-TUR-02): a linha da lista mais próxima aula, alunos e a regra de desativação.
export interface ClassDetail extends TrainingClass {
  nextClass: { date: string; startsAt: string; endsAt: string; teacher: Choice | null } | null;
  students: { id: string; name: string; primary: boolean; belt: string | null; beltColor: string | null; beltSecondaryColor: string | null; degree: number }[];
  deactivation: { allowed: boolean; blockingStudents: number; blockingList: { id: string; name: string; modality: string }[] };
  lastChange: { at: string; by: string | null } | null;
}

// Painel da turma. O servidor decide o alcance: 403 vira "sem permissão" e 404 "não encontrada".
export function useClass(id: string) {
  const q = useApiQuery<ClassDetail>(`/classes/${id}`);
  return {
    status: q.status === "idle" ? "loading" : q.status,
    klass: q.data,
    retry: q.reload,
    // Recarrega sem passar por "carregando" (depois de desativar).
    refresh: q.refresh,
  } as const;
}

export const deactivateClass = (id: string) => api<ClassDetail>(`/classes/${id}/deactivate`, { method: "POST" });

// Espelha ClassInput e ClassOptions do OpenAPI (RF-TUR-03).
export interface ClassInput {
  unitId?: string;
  // Sem nome: o servidor o gera (RN-TUR-01).
  style: string | null;
  level: string | null;
  modalityId: string;
  ageRangeId: string | null;
  schedule: { weekday: number; startsAt: string; endsAt: string }[];
  headTeacherId: string;
  assistantIds: string[];
  notifyClass?: boolean;
}
export interface ClassOptions {
  // Cada professor traz as modalidades que ensina (RN-TUR-05): a janela só oferece quem ensina a da turma.
  // RN-MOD-05: cada modalidade traz os estilos dela; os níveis valem para todas.
  units: { id: string; name: string; modalities: (Choice & { styles: ClassChoice[] })[]; teachers: (Choice & { modalityIds: string[] })[]; holidays: { code: string; date: string }[] }[];
  ageRanges: { id: string; name: string; minAge: number; maxAge: number | null }[];
  levels: ClassChoice[];
}
export const createClass = (input: ClassInput) => api<ClassDetail>("/classes", { method: "POST", body: input });
export const updateClass = (id: string, input: ClassInput) => api<ClassDetail & { scheduleChanged: boolean }>(`/classes/${id}`, { method: "PUT", body: input });

// Opções do formulário; só carregam com a janela aberta. 403 vira "sem permissão".
export function useClassOptions(enabled: boolean) {
  const q = useApiQuery<ClassOptions>(enabled ? "/classes/options" : null);
  return {
    status: q.status === "idle" ? "loading" : q.status === "notFound" ? "error" : q.status,
    options: q.data,
    retry: q.reload,
  } as const;
}
