import { useApiQuery } from "@/lib/useApiQuery";
import type { AgendaLesson } from "./useAgenda";

// Espelha LessonDetail do OpenAPI (docs/openapi.yaml).
export interface LessonDetail extends AgendaLesson {
  visibilityClass: AgendaLesson["teacher"] | null;
  head: AgendaLesson["teacher"] | null;
  activeStudents: number;
  trialClasses: number;
  groupLink: string | null;
  canViewClass: boolean;
  followingEdited: number;
  followingCount: number;
  followingUntil: string | null;
  /** RN-AGE-09: aula cancelada pelo feriado que ainda não terminou, para quem tem "Feriados e recessos" na unidade. */
  canTeachAnyway: boolean;
  /** Conta que criou a aula avulsa; nulo na aula da turma e na avulsa sem conta (a tela escreve "Sistema"). */
  createdBy?: AgendaLesson["teacher"] | null;
}

// GET /agenda/lessons/{id}: 403 vira "sem permissão" e 404 "aula não encontrada".
export function useLesson(id: string) {
  const q = useApiQuery<LessonDetail>(`/agenda/lessons/${id}`);
  return {
    status: q.status === "idle" ? ("loading" as const) : q.status,
    lesson: q.data,
    retry: q.reload,
  };
}
