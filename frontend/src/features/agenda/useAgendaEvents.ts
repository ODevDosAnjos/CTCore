import { api } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";

export type EventKind = "SEMINAR" | "MEETING" | "OTHER";

// Espelha AgendaEvent e AgendaEventInput do OpenAPI (docs/openapi.yaml, issue 909).
export interface AgendaEvent {
  id: string;
  kind: EventKind;
  unit: { id: string; name: string };
  title: string;
  date: string;
  startsAt: string;
  endsAt: string;
  notes: string | null;
  canEdit: boolean;
  createdBy: { id: string; name: string | null } | null;
}

export interface AgendaEventInput {
  unitId: string;
  kind: EventKind;
  title: string;
  date: string;
  startsAt: string;
  endsAt: string;
  notes?: string;
}

export const createEvent = (body: AgendaEventInput) => api<AgendaEvent>("/agenda/events", { method: "POST", body });
export const updateEvent = (id: string, body: AgendaEventInput) => api<AgendaEvent>(`/agenda/events/${id}`, { method: "PUT", body });
export const deleteEvent = (id: string) => api<void>(`/agenda/events/${id}`, { method: "DELETE" });

// GET /agenda/events/{id}: 403 vira "sem permissão" e 404 "evento não encontrado".
export function useAgendaEvent(id: string) {
  const q = useApiQuery<AgendaEvent>(`/agenda/events/${id}`);
  return { status: q.status === "idle" ? ("loading" as const) : q.status, event: q.data, retry: q.reload };
}
