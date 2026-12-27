import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, type To } from "react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Tone } from "@/components/ui/status-tone";
import { addDays, brShort, hourLabel, rangeLabel, weekDays, weekday } from "./agendaDates";

const STRIP = "block min-h-11 break-words rounded-md bg-muted p-2 text-xs";

// Quadro por dia das três agendas (issue 908, RF-AGE-01, RF-POR-04). Só desenha: quem usa converte os dados.
export interface BoardItem {
  id: string;
  date: string;
  startsAt: string;
  endsAt: string;
  name: string;
  teacher?: string;
  unit?: string;
  color: string;
  cancelled?: boolean;
  badges?: { label: string; tone: Tone }[];
  /** Linhas de texto abaixo do professor (alunos, motivo, resumo). */
  lines?: (string | null | false | undefined)[];
  to?: To;
  /** Fica fora do link do cartão (ex.: "Ver aviso"). */
  footer?: ReactNode;
}

export interface BoardNoClass {
  id: string;
  date: string;
  reason: string;
  to?: To;
}

const DAY = "(?:Seg|Ter|Qua|Qui|Sex|Sáb|Dom)";
const GROUP = `${DAY}(?:(?:, | e )${DAY})* \\d{1,2}h(?:\\d{2})?`;
const SCHEDULE = new RegExp(`^${GROUP}(?:, ${GROUP})*$`);

/** Tira do nome da turma o último trecho, quando ele é de dias e horário (RN-TUR-01): o cartão já mostra o horário. */
export const cardName = (name: string) => {
  const i = name.lastIndexOf(" · ");
  return i > 0 && SCHEDULE.test(name.slice(i + 3)) ? name.slice(0, i) : name;
};

const narrow = () => window.innerWidth < 768;
// Até 767 px, um dia por vez (R7).
function useNarrow() {
  const [value, setValue] = useState(narrow);
  useEffect(() => {
    const on = () => setValue(narrow());
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return value;
}

function Card({ item }: { item: BoardItem }) {
  const { t } = useTranslation();
  const body = (
    <>
      <span className="text-muted-foreground">
        {hourLabel(item.startsAt)}–{hourLabel(item.endsAt)}
      </span>
      <span className={`font-semibold ${item.cancelled ? "line-through" : ""}`}>{cardName(item.name)}</span>
      {item.teacher && <span className="text-muted-foreground">{item.teacher}</span>}
      {item.unit && <span className="text-muted-foreground">{item.unit}</span>}
      {item.lines?.filter(Boolean).map((line) => <span key={line as string}>{line}</span>)}
      <span className="flex flex-wrap gap-1 empty:hidden">
        {item.cancelled && <Badge tone="danger">{t("agenda.cancelled")}</Badge>}
        {item.badges?.map((b) => (
          <Badge key={b.label} tone={b.tone} className="h-auto min-h-[22px] whitespace-normal">
            {b.label}
          </Badge>
        ))}
      </span>
    </>
  );
  const box = "flex min-h-11 min-w-0 flex-col gap-0.5 p-2";
  return (
    <li
      className="min-w-0 break-words rounded-md border border-l-4 text-xs"
      style={{ borderLeftColor: item.cancelled ? "var(--divider)" : item.color, backgroundColor: item.cancelled ? "var(--surface-soft)" : `color-mix(in srgb, ${item.color} 12%, var(--card))` }}
    >
      {item.to ? (
        <Link to={item.to} draggable={false} className={`${box} rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}>
          {body}
        </Link>
      ) : (
        <div className={box}>{body}</div>
      )}
      {item.footer && <div className="px-2 pb-1">{item.footer}</div>}
    </li>
  );
}

/** Conteúdo de um dia: a faixa de dia sem aula no topo, as aulas em ordem de horário ou "Sem aulas". */
export function DayColumn({ items, noClass = [] }: { items: BoardItem[]; noClass?: BoardNoClass[] }) {
  const { t } = useTranslation();
  const sorted = [...items].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  return (
    <>
      {noClass.map((n) => {
        const text = (
          <>
            <strong className="block">{t("agenda.noClass")}</strong>
            <span className="text-muted-foreground">{n.reason}</span>
          </>
        );
        return n.to ? (
          <Link key={n.id} data-no-class to={n.to} draggable={false} aria-label={t("agenda.recess.open", { reason: n.reason })} className={`${STRIP} underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}>
            {text}
          </Link>
        ) : (
          <p key={n.id} data-no-class className={STRIP}>
            {text}
          </p>
        );
      })}
      {sorted.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {sorted.map((i) => (
            <Card key={i.id} item={i} />
          ))}
        </ul>
      ) : (
        noClass.length === 0 && <p className="text-xs text-muted-foreground">{t("agenda.noLessons")}</p>
      )}
    </>
  );
}

/** Barra ("Hoje", setas, período e o que a tela acrescentar) e o quadro. `status` entra no lugar do quadro (carregando, erro). */
export function WeekBoard({
  today,
  selected,
  onSelect,
  items,
  noClass,
  toolbar,
  status,
}: {
  today: string;
  /** Dia que define a semana mostrada e, no celular, o dia aberto. */
  selected: string;
  onSelect: (iso: string) => void;
  items: BoardItem[];
  noClass: BoardNoClass[];
  toolbar?: ReactNode;
  status?: ReactNode;
}) {
  const { t } = useTranslation();
  const isNarrow = useNarrow();
  const days = weekDays(selected);
  const name = (d: string) => `${t(`agenda.weekdays.${weekday(d)}`)} ${brShort(d)}`;
  const column = (d: string) => <DayColumn items={items.filter((i) => i.date === d)} noClass={noClass.filter((n) => n.date === d)} />;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
        <Button variant="outline" size="sm" onClick={() => onSelect(today)}>
          {t("agenda.today")}
        </Button>
        <Button variant="outline" size="sm" aria-label={t("agenda.prevWeek")} title={t("agenda.prevWeek")} onClick={() => onSelect(addDays(selected, -7))}>
          <ChevronLeft aria-hidden="true" />
        </Button>
        <Button variant="outline" size="sm" aria-label={t("agenda.nextWeek")} title={t("agenda.nextWeek")} onClick={() => onSelect(addDays(selected, 7))}>
          <ChevronRight aria-hidden="true" />
        </Button>
        <span aria-live="polite" className="font-semibold">
          {rangeLabel(days[0], days[6])}
        </span>
        <span className="grow" />
        {toolbar}
      </div>
      {isNarrow && (
        <div role="group" aria-label={t("agenda.dayPicker")} className="grid grid-cols-7 gap-1">
          {days.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={d === selected}
              aria-current={d === today ? "date" : undefined}
              onClick={() => onSelect(d)}
              className={`flex min-h-11 flex-col items-center justify-center rounded-md border text-xs hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${d === selected ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90" : "bg-card"} ${d === today ? "font-bold underline" : ""}`}
            >
              <span>{t(`agenda.weekdays.${weekday(d)}`)}</span>{" "}
              <span className="text-base font-semibold">{Number(d.slice(8))}</span>
            </button>
          ))}
        </div>
      )}
      {status ??
        (isNarrow ? (
          <section aria-label={name(selected)} data-day={selected} className="flex flex-col gap-2">
            {column(selected)}
          </section>
        ) : (
          <div role="group" aria-label={t("agenda.board")} tabIndex={0} className="overflow-x-auto rounded-xl border bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <div className="grid grid-cols-[repeat(7,minmax(7.5rem,1fr))]">
              {days.map((d) => (
                <section key={d} aria-label={name(d)} aria-current={d === today ? "date" : undefined} data-day={d} className="flex min-w-0 flex-col gap-2 border-l border-divider p-1.5 first:border-l-0">
                  <h2 className={`-mx-1.5 -mt-1.5 border-b px-2 py-2 text-center font-sans ${d === today ? "bg-muted" : "bg-surface-soft"}`}>
                    <span className="block text-xs font-normal text-muted-foreground">{t(`agenda.weekdays.${weekday(d)}`)}</span>
                    <span className="block font-heading text-[22px] font-semibold leading-tight">{Number(d.slice(8))}</span>
                  </h2>
                  {column(d)}
                </section>
              ))}
            </div>
          </div>
        ))}
    </div>
  );
}
