import { reasonLabel } from "@/features/reasons/reasonLabel";
import { api } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";

export interface Choice {
  id: string;
  name: string;
}

// Espelham NoClassDayItem e NoClassDayInput do OpenAPI (docs/openapi.yaml). O Recesso é um tipo de Evento da Agenda (issue 909).
export interface NoClassDayItem {
  id: string;
  unit: Choice;
  startsOn: string;
  endsOn: string;
  reason: string | null;
  reasonText: string | null;
  origin: "COORDINATOR" | "UNIT";
  allClasses: boolean;
  classes: Choice[];
  notice: { mode: NoticeMode; sendAt: string | null; status: "NOT_NOTIFIED" | "SCHEDULED" | "SENT"; sentAt: string | null };
  cancelledLessons: number;
  canEdit: boolean;
  unitsInBatch: number;
  /** Conta que lançou o dia; nulo quando o sistema o gerou (a tela escreve "Sistema"). */
  createdBy?: Choice | null;
}

export type NoticeMode = "NONE" | "NOW" | "SCHEDULED";

export type Notice = NoClassDayItem["notice"];

export interface NoClassDayInput {
  unitIds: string[];
  startsOn: string;
  endsOn: string;
  reason: string;
  reasonText?: string;
  classIds?: string[];
}

export interface PreviewLesson {
  id: string;
  date: string;
  startsAt: string;
  endsAt: string;
  class: Choice | null;
  title: string | null;
}

export interface Preview {
  units: { unit: Choice; lessons: PreviewLesson[] }[];
}

export const createDay = (body: NoClassDayInput) => api<NoClassDayItem[]>("/no-class-days", { method: "POST", body });
export const updateDay = (id: string, body: NoClassDayInput) => api<NoClassDayItem>(`/no-class-days/${id}`, { method: "PUT", body });
export const deleteDay = (id: string, notify: boolean) => api<void>(`/no-class-days/${id}?notify=${notify}`, { method: "DELETE" });

// GET /no-class-days/{id}: 403 vira "sem permissão" e 404 "recesso não encontrado" (o feriado não tem painel).
export function useRecess(id: string) {
  const q = useApiQuery<NoClassDayItem>(`/no-class-days/${id}`);
  return { status: q.status === "idle" ? ("loading" as const) : q.status, recess: q.data, retry: q.reload };
}

// GET /no-class-days/preview: as aulas que o período cancelaria. Só consulta com datas válidas; muda com unidades, período e turmas.
export function usePreview(unitIds: string[], startsOn: string, endsOn: string, classIds: string[]) {
  const valid = unitIds.length > 0 && /^\d{4}-\d{2}-\d{2}$/.test(startsOn) && /^\d{4}-\d{2}-\d{2}$/.test(endsOn) && endsOn >= startsOn;
  const params = new URLSearchParams({ startsOn, endsOn });
  for (const u of unitIds) params.append("unitIds", u);
  for (const c of classIds) params.append("classIds", c);
  const r = useApiQuery<Preview>(valid ? `/no-class-days/preview?${params}` : null);
  return {
    status: !valid ? ("idle" as const) : r.status === "ready" ? ("ready" as const) : r.status === "loading" || r.status === "idle" ? ("loading" as const) : ("error" as const),
    data: valid ? r.data : undefined,
    retry: r.reload,
  };
}

/** O motivo que as telas mostram: o rótulo do código, o texto do "Outro" ou o texto antigo. */
export const dayReason = (t: (key: string) => string, d: Pick<NoClassDayItem, "reason" | "reasonText">) => reasonLabel(t, d.reason, d.reasonText);
