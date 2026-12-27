import { useApiQuery } from "@/lib/useApiQuery";
import type { AgendaEvent } from "./useAgendaEvents";

export interface Choice {
  id: string;
  name: string;
}

// Espelha AgendaLesson do OpenAPI (docs/openapi.yaml). `class` é a turma; a aula avulsa não tem turma e traz `title`.
export interface AgendaLesson {
  id: string;
  date: string;
  startsAt: string;
  endsAt: string;
  status: "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  cancelReason: string | null;
  cancelReasonCode: "TEACHER_UNAVAILABLE" | "HOLIDAY" | "ACADEMY_EVENT" | "OTHER" | null;
  class: Choice | null;
  title: string | null;
  unit: Choice;
  modality: Choice;
  /** Nulo enquanto ninguém foi escolhido (RN-PRO-05): a tela escreve "Professor a Definir". */
  teacher: Choice | null;
  substitute: boolean;
  canEdit: boolean;
  canCancel: boolean;
  activeStudents: number;
  trialClasses: number;
}

// `origin` HOLIDAY é o feriado automático (sem painel); COORDINATOR e UNIT são o Recesso, que abre o painel (issue 909).
export interface NoClassDay {
  id: string;
  origin: "HOLIDAY" | "COORDINATOR" | "UNIT";
  startsOn: string;
  endsOn: string;
  reason: string;
}

// Espelha Agenda do OpenAPI.
export interface AgendaData {
  units: Choice[];
  unit: Choice | null;
  teachers: Choice[];
  modalities: Choice[];
  lessons: AgendaLesson[];
  noClassDays: NoClassDay[];
  events: AgendaEvent[];
}

export interface AgendaQuery {
  from: string;
  to: string;
  unitId: string;
  teacherId: string;
  modalityId: string;
}

// GET /agenda. O servidor decide o alcance: 403 vira "sem permissão". Os dados anteriores ficam para os filtros não sumirem enquanto carrega.
export function useAgenda(q: AgendaQuery) {
  const params = new URLSearchParams({ from: q.from, to: q.to });
  for (const k of ["unitId", "teacherId", "modalityId"] as const) if (q[k]) params.set(k, q[k]);
  const r = useApiQuery<AgendaData>(`/agenda?${params}`, true);
  return {
    status: r.status === "ready" ? ("ready" as const) : r.status === "forbidden" ? ("forbidden" as const) : r.status === "loading" ? ("loading" as const) : ("error" as const),
    data: r.data,
    last: r.last,
    retry: r.reload,
  };
}
