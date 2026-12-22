import { Link, useLocation } from "react-router";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { hourLabel } from "./agendaDates";
import type { AgendaEvent } from "./useAgendaEvents";
import type { NoClassDay } from "./useAgenda";

// Issue 909: Seminário, Reunião e Outro na Agenda de gestão; o cartão abre o painel do evento (gaveta sobre a Agenda).
const EVENT_COLOR = "var(--muted-foreground)";

export function GridEventCard({ event, top, height }: { event: AgendaEvent; top: number; height: number }) {
  const { t } = useTranslation();
  const { search } = useLocation();
  return (
    <li className="absolute inset-x-0.5 min-w-0 overflow-hidden rounded-md border border-l-4 bg-surface-soft text-xs" style={{ top, height, borderLeftColor: EVENT_COLOR }}>
      <Link to={{ pathname: `/agenda/eventos/${event.id}`, search }} className="flex h-full min-w-0 flex-col gap-px p-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span className="text-[11px] text-muted-foreground">
          {hourLabel(event.startsAt)}–{hourLabel(event.endsAt)}
        </span>
        <span className="truncate font-semibold">{event.title}</span>
        <span className="mt-0.5 flex flex-wrap gap-1">
          <Badge tone="neutral">{t(`agenda.event.kinds.${event.kind}`)}</Badge>
        </span>
      </Link>
    </li>
  );
}

export function DayEventCard({ event }: { event: AgendaEvent }) {
  const { t } = useTranslation();
  const { search } = useLocation();
  return (
    <li className="min-w-0 rounded-lg border border-l-4 bg-surface-soft text-sm break-words" style={{ borderLeftColor: EVENT_COLOR }}>
      <Link to={{ pathname: `/agenda/eventos/${event.id}`, search }} className="flex min-h-14 min-w-0 items-center gap-3 p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span className="flex w-12 shrink-0 flex-col">
          <span className="text-lg font-semibold leading-tight">{hourLabel(event.startsAt)}</span>
          <span className="text-[11px] text-muted-foreground">{t("agenda.until", { time: hourLabel(event.endsAt) })}</span>
        </span>
        <span className="flex min-w-0 grow flex-col gap-0.5">
          <span className="font-semibold">{event.title}</span>
          <span className="flex flex-wrap gap-1">
            <Badge tone="neutral">{t(`agenda.event.kinds.${event.kind}`)}</Badge>
          </span>
        </span>
      </Link>
    </li>
  );
}

// O Recesso abre o painel; o feriado automático não tem painel de edição (RF-AGE-05, RN-AGE-09).
export const recessPath = (off: NoClassDay, search: string) => (off.origin === "HOLIDAY" ? null : { pathname: `/agenda/recessos/${off.id}`, search });
