import { reasonLabel } from "@/features/reasons/reasonLabel";
import { api } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";

export interface Choice {
  id: string;
  name: string;
}

// Espelham NoClassDayList, NoClassDayItem, NoClassDayHoliday e NoClassDayInput do OpenAPI (docs/openapi.yaml).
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

// Feriado nacional automático da unidade (RN-AGE-09): o sistema cria, cancela as aulas de turma e agenda o aviso.
export interface Holiday {
  id: string;
  code: string | null;
  date: string;
  affectedLessons: number;
  notice: Notice;
}

export interface NoClassDayList {
  units: Choice[];
  unit: Choice | null;
  days: NoClassDayItem[];
  holidays: Holiday[];
}

export interface NoClassDayInput {
  unitIds: string[];
  startsOn: string;
  endsOn: string;
  reason: string;
  reasonText?: string;
  classIds?: string[];
  notice: { mode: NoticeMode; sendAt?: string };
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
export const skipNotice = (id: string) => api<void>(`/no-class-days/${id}/skip-notice`, { method: "POST" });

// GET /no-class-days. O servidor decide o alcance: 403 vira "sem permissão". Os dados anteriores ficam para a escolha de unidade não sumir ao carregar.
export function useNoClassDays(unitId: string) {
  const r = useApiQuery<NoClassDayList>(`/no-class-days${unitId ? `?unitId=${unitId}` : ""}`, true);
  return {
    status: r.status === "ready" ? ("ready" as const) : r.status === "forbidden" ? ("forbidden" as const) : r.status === "loading" ? ("loading" as const) : ("error" as const),
    data: r.data,
    last: r.last,
    retry: r.reload,
  };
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
