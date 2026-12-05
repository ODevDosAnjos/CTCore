import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { LessonDetail } from "./useLesson";

export type CancelCode = "TEACHER_UNAVAILABLE" | "HOLIDAY" | "ACADEMY_EVENT" | "OTHER";

// Espelha LessonEditInput e LessonCancelInput do OpenAPI (RF-AGE-03).
export interface LessonEditInput {
  scope: "THIS" | "FOLLOWING";
  date: string;
  startsAt: string;
  endsAt: string;
  teacherId: string;
  reason?: string;
  reasonText?: string;
}

export interface LessonCancelInput {
  reason: CancelCode;
  reasonText?: string;
  channels: ("EMAIL" | "WHATSAPP")[];
  trialDecision?: "REBOOK" | "CANCEL_TRIALS";
}

// Espelha LessonCreateInput (RF-AGE-04).
export interface LessonCreateInput {
  unitId: string;
  modalityId: string;
  date: string;
  startsAt: string;
  endsAt: string;
  teacherId: string;
  visibilityClassId?: string;
}

export const createLesson = (body: LessonCreateInput) => api<LessonDetail>("/agenda/lessons", { method: "POST", body });
export const editLesson = (id: string, body: LessonEditInput) => api<LessonDetail>(`/agenda/lessons/${id}`, { method: "PUT", body });
export const cancelLesson = (id: string, body: LessonCancelInput) => api<LessonDetail>(`/agenda/lessons/${id}/cancel`, { method: "POST", body });
export const teachAnyway = (id: string) => api<LessonDetail>(`/agenda/lessons/${id}/teach-anyway`, { method: "POST" });

// Opções de professor: os ativos da unidade da aula, vindos de GET /agenda (o servidor recusa com 422 o que não servir).
export function useUnitTeachers(unitId: string, date: string) {
  const [tick, setTick] = useState(0);
  const [done, setDone] = useState<{ tick: number; teachers?: { id: string; name: string }[]; failure?: "forbidden" | "error" }>();
  useEffect(() => {
    let alive = true;
    api<{ teachers: { id: string; name: string }[] }>(`/agenda?from=${date}&to=${date}&unitId=${unitId}`).then(
      (d) => alive && setDone({ tick, teachers: d.teachers }),
      (e) => alive && setDone({ tick, failure: e instanceof ApiError && e.status === 403 ? "forbidden" : "error" }),
    );
    return () => {
      alive = false;
    };
  }, [unitId, date, tick]);
  const current = done?.tick === tick ? done : undefined;
  return {
    status: !current ? ("loading" as const) : (current.failure ?? ("ready" as const)),
    teachers: current?.teachers ?? [],
    retry: () => setTick((n) => n + 1),
  };
}

// Turmas ativas da unidade para a visibilidade da aula avulsa (GET /classes). Sem permissão (403), só "todas as turmas" é oferecido; outra falha pede nova tentativa.
// A lista de turmas já traz a modalidade: a Nova aula avulsa filtra por ela (issue 655, D7).
export type ActiveClass = { id: string; name: string; modality: { id: string; name: string } };

export function useActiveClasses(unitId: string) {
  const [tick, setTick] = useState(0);
  const [done, setDone] = useState<{ tick: number; classes?: ActiveClass[]; failure?: true }>();
  useEffect(() => {
    let alive = true;
    api<{ items: ActiveClass[] }>(`/classes?unitId=${unitId}&status=ACTIVE&size=100`).then(
      (d) => alive && setDone({ tick, classes: d.items }),
      (e) => alive && setDone(e instanceof ApiError && e.status === 403 ? { tick, classes: [] } : { tick, failure: true }),
    );
    return () => {
      alive = false;
    };
  }, [unitId, tick]);
  const current = done?.tick === tick ? done : undefined;
  return {
    status: !current ? ("loading" as const) : current.failure ? ("error" as const) : ("ready" as const),
    classes: current?.classes ?? [],
    retry: () => setTick((n) => n + 1),
  };
}
