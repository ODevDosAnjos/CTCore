// Regras dos dados públicos (issue 627), as mesmas do servidor (WebLink.java e OpeningHours.java): usadas pelas telas e pelo MSW.

export const WEB_LINK_MAX = 200;
export const ABOUT_MAX = 300;
export const MAX_PERIODS_PER_DAY = 4;

/** D2: vazio vale (limpa); senão http ou https, host com ponto, sem espaço, até 200 caracteres. */
export function isWebLink(raw: string | null | undefined): boolean {
  const value = (raw ?? "").trim();
  if (value === "") return true;
  if (value.length > WEB_LINK_MAX || /\s/.test(value)) return false;
  try {
    const url = new URL(value);
    const host = url.hostname;
    return (url.protocol === "http:" || url.protocol === "https:") && host.includes(".") && !host.startsWith(".") && !host.endsWith(".");
  } catch {
    return false;
  }
}

export interface OpeningPeriod {
  weekday: number;
  start: string;
  end: string;
}
export type PeriodProblem = "weekday" | "time" | "order" | "overlap" | "max";

const TIME = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

/** D3: problemas na ordem em que o servidor os acha (o primeiro é o que ele devolve em `openingHours[i]`). */
export function openingHoursProblems(periods: OpeningPeriod[]): { index: number; problem: PeriodProblem }[] {
  const found: { index: number; problem: PeriodProblem }[] = [];
  periods.forEach((p, index) => {
    if (!Number.isInteger(p.weekday) || p.weekday < 1 || p.weekday > 7) found.push({ index, problem: "weekday" });
    else if (!TIME.test(p.start) || !TIME.test(p.end)) found.push({ index, problem: "time" });
    else if (p.start >= p.end) found.push({ index, problem: "order" });
  });
  if (found.length) return found;
  const order = periods.map((_, i) => i).sort((a, b) => periods[a].weekday - periods[b].weekday || periods[a].start.localeCompare(periods[b].start));
  let perDay = 0;
  order.forEach((index, k) => {
    const previous = k === 0 ? undefined : periods[order[k - 1]];
    const sameDay = previous?.weekday === periods[index].weekday;
    perDay = sameDay ? perDay + 1 : 1;
    if (perDay > MAX_PERIODS_PER_DAY) found.push({ index, problem: "max" });
    else if (sameDay && previous!.end > periods[index].start) found.push({ index, problem: "overlap" });
  });
  return found;
}
