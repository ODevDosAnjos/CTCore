import type { TFunction } from "i18next";

type Slot = { weekday: number; startsAt: string; endsAt: string };

// "19:30" vira "19h30"; "07:00" vira "7h" (sem zero à esquerda e sem ":00").
export const hourText = (hhmm: string) => hhmm.slice(0, 5).replace(/^0/, "").replace(":00", "h").replace(":", "h");

const list = new Intl.ListFormat("pt-BR", { style: "long", type: "conjunction" });

// RF-TUR-01 (canvas): dias agrupados pelo horário, "Seg, Qua e Sex · 19h30–21h"; horários diferentes viram um trecho cada, separados por " · ".
export function scheduleText(t: TFunction, schedule: Slot[]): string {
  if (schedule.length === 0) return t("classes.none");
  const groups = new Map<string, { days: string[]; from: string; to: string }>();
  for (const s of [...schedule].sort((a, b) => a.weekday - b.weekday)) {
    const key = `${s.startsAt}-${s.endsAt}`;
    const g = groups.get(key) ?? { days: [], from: hourText(s.startsAt), to: hourText(s.endsAt) };
    g.days.push(t(`classes.weekdays.${s.weekday}`));
    groups.set(key, g);
  }
  return [...groups.values()].map((g) => t("classes.slotText", { days: list.format(g.days), from: g.from, to: g.to })).join(" · ");
}

type NameParts = { modality: string; ageRange: string | null; style: string | null; level: string | null; schedule: Pick<Slot, "weekday" | "startsAt">[] };

// RN-TUR-01: "Modalidade · Faixa · Estilo · Nível ou público · dias e hora de início", cada parte só quando houver. Dias agrupados pela hora
// de início ("Seg, Qua e Sex 19h"), grupos na ordem da semana separados por ", ". Mesmo texto do servidor (TrainingClasses.className); os
// casos de backend/src/test/resources/class-names.json prendem os dois. `style` e `level` já são o rótulo; `day` dá o do dia (1 = segunda).
export function className(p: NameParts, day: (weekday: number) => string): string {
  const groups = new Map<string, string[]>();
  for (const s of [...p.schedule].sort((a, b) => a.weekday - b.weekday)) groups.set(s.startsAt, [...(groups.get(s.startsAt) ?? []), day(s.weekday)]);
  const when = [...groups].map(([start, days]) => `${list.format(days)} ${hourText(start)}`).join(", ");
  return [p.modality, p.ageRange, p.style, p.level, when].filter(Boolean).join(" · ");
}

export const classNameText = (t: TFunction, p: NameParts) => className(p, (d) => t(`classes.weekdays.${d}`));

// RF-TUR-03 (D5): feriados que caem nos dias da semana da turma (1 = segunda ... 7 = domingo).
export const holidaysOn = <H extends { date: string }>(holidays: H[], weekdays: number[]) =>
  holidays.filter((h) => weekdays.includes(new Date(`${h.date}T12:00:00Z`).getUTCDay() || 7));
