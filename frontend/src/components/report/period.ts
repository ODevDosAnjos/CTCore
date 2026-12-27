import type { TFunction } from "i18next";
import { formatDate } from "@/lib/format";

/** O período como o servidor manda (RN-REL-02, RN-REL-03; `ReportPeriod` no back-end). Datas AAAA-MM-DD, mês AAAA-MM. */
export type ReportPeriod = {
  from: string;
  to: string;
  previousFrom: string;
  previousTo: string;
  months: { month: string; inProgress: boolean }[];
};

const monthName = (iso: string, month: "long" | "short") =>
  new Intl.DateTimeFormat("pt-BR", { month, timeZone: "UTC" }).format(new Date(`${iso.slice(0, 7)}-01T00:00:00Z`)).replace(".", "");

/** "out/2026", para os eixos e linhas dos relatórios. */
export const monthLabel = (iso: string) => `${monthName(iso, "short")}/${iso.slice(0, 4)}`;

const isLastDay = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) + 86_400_000).getUTCDate() === 1;

/** Nome do período anterior: "setembro", "setembro, até o dia 26", "nov/2025 a abr/2026" ou "02/09 a 11/09/2026". */
export function previousPeriodLabel({ from, previousFrom, previousTo }: ReportPeriod, t: TFunction): string {
  if (from.endsWith("-01") && previousFrom.endsWith("-01")) {
    if (previousFrom.slice(0, 7) !== previousTo.slice(0, 7)) return t("report.range", { from: monthLabel(previousFrom), to: monthLabel(previousTo) });
    const month = monthName(previousFrom, "long");
    return isLastDay(previousTo) ? month : t("report.untilDay", { month, day: Number(previousTo.slice(8)) });
  }
  const start = formatDate(previousFrom);
  return t("report.range", { from: previousFrom.slice(0, 4) === previousTo.slice(0, 4) ? start.slice(0, 5) : start, to: formatDate(previousTo) });
}

/** Variação em percentual inteiro, sem tom de bom ou ruim (issue 163, D4). Sem base anterior não há percentual. */
export function variationText(value: number, previous: number, period: ReportPeriod, t: TFunction): string {
  if (previous === 0) return t("report.noComparison");
  const percent = Math.round(((value - previous) / Math.abs(previous)) * 100) || 0;
  return t("report.variation", {
    arrow: percent > 0 ? "↑" : percent < 0 ? "↓" : "→",
    percent: percent.toLocaleString("pt-BR", { signDisplay: "exceptZero" }),
    period: previousPeriodLabel(period, t),
  });
}
