import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router";
import { GridEventCard, recessPath } from "./EventCards";
import { hourLabel, minutes, weekDays, weekday } from "./agendaDates";
import { GridLessonCard } from "./LessonCard";
import type { AgendaData } from "./useAgenda";

// O Recesso vem antes do feriado no mesmo dia: é ele que abre o painel (issue 909).
export const noClassOn = (data: AgendaData, day: string) => {
  const on = data.noClassDays.filter((n) => n.startsOn <= day && day <= n.endsOn);
  return on.find((n) => n.origin !== "HOLIDAY") ?? on[0];
};

const HOUR = 52; // px por hora (canvas)

// RF-AGE-01: domingo a sábado em colunas, escala de horas de 7h a 21h (estende-se se houver aula fora da faixa) e cartão posicionado pelo início, com altura pela duração.
export function AgendaWeekGrid({ data, anchor, today }: { data: AgendaData; anchor: string; today: string }) {
  const { t } = useTranslation();
  const days = weekDays(anchor);
  const { search } = useLocation();
  const timed = [...data.lessons, ...data.events];
  const first = Math.min(7, ...timed.map((l) => Math.floor(minutes(l.startsAt) / 60)));
  const last = Math.max(21, ...timed.map((l) => Math.ceil(minutes(l.endsAt) / 60) - 1));
  const hours = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const height = hours.length * HOUR;
  const cols = "grid grid-cols-[56px_repeat(7,minmax(0,1fr))]";
  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <div className="min-w-[56rem]">
        <div className={`${cols} border-b bg-surface-soft`}>
          <div />
          {days.map((d) => (
            <div key={d} className={`border-l border-divider px-2 py-2.5 text-center ${d === today ? "bg-muted" : ""}`} aria-current={d === today ? "date" : undefined}>
              <div className="text-xs text-muted-foreground">{t(`agenda.weekdays.${weekday(d)}`)}</div>
              <div className="font-heading text-[22px] font-semibold leading-tight">{Number(d.slice(8))}</div>
            </div>
          ))}
        </div>
        <div className={`${cols} pt-2`}>
          <div aria-hidden="true">
            {hours.map((h) => (
              <div key={h} style={{ height: HOUR }} className="-translate-y-[7px] pr-2 text-right text-[11px] text-muted-foreground">
                {hourLabel(`${h}:00`)}
              </div>
            ))}
          </div>
          {days.map((d) => {
            const off = noClassOn(data, d);
            return (
              <ul
                key={d}
                aria-label={`${t(`agenda.weekdays.${weekday(d)}`)} ${Number(d.slice(8))}`}
                data-day={d}
                className="relative border-l border-divider"
                style={{ height, backgroundImage: `repeating-linear-gradient(to bottom, transparent 0 ${HOUR - 1}px, var(--divider) ${HOUR - 1}px ${HOUR}px)` }}
              >
                {off && (
                  <li
                    data-no-class
                    className="absolute inset-0 flex items-start justify-center pt-[140px]"
                    style={{ background: "repeating-linear-gradient(135deg, var(--divider) 0 8px, var(--muted) 8px 16px)" }}
                  >
                    {(() => {
                      const card = (
                        <div className="w-[120px] rounded-lg border bg-card p-2.5 text-center">
                          <div className="text-[13px] font-semibold">{t("agenda.noClass")}</div>
                          <div className="text-xs text-muted-foreground">{off.reason}</div>
                        </div>
                      );
                      const to = recessPath(off, search);
                      return to ? (
                        <Link to={to} aria-label={t("agenda.recess.open", { reason: off.reason })} className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                          {card}
                        </Link>
                      ) : (
                        card
                      );
                    })()}
                  </li>
                )}
                {data.lessons
                  .filter((l) => l.date === d)
                  .map((l) => (
                    <GridLessonCard key={l.id} lesson={l} top={((minutes(l.startsAt) - first * 60) * HOUR) / 60 + 2} height={((minutes(l.endsAt) - minutes(l.startsAt)) * HOUR) / 60 - 4} />
                  ))}
                {data.events
                  .filter((e) => e.date === d)
                  .map((e) => (
                    <GridEventCard key={e.id} event={e} top={((minutes(e.startsAt) - first * 60) * HOUR) / 60 + 2} height={((minutes(e.endsAt) - minutes(e.startsAt)) * HOUR) / 60 - 4} />
                  ))}
              </ul>
            );
          })}
        </div>
      </div>
    </div>
  );
}

