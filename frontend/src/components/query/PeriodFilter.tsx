import { useState } from "react";
import { useTranslation } from "react-i18next";
import { DEFAULT_TZ } from "@/lib/format";
import { DateField } from "@/components/ui/date-field";

const SHORTCUTS = [
  { key: "today", back: 0, days: 1 },
  { key: "yesterday", back: 1, days: 1 },
  { key: "d7", back: 0, days: 7 },
  { key: "d15", back: 0, days: 15 },
  { key: "d30", back: 0, days: 30 },
] as const;

/** Atalhos dos relatórios (RN-REL-02, issue 163): meses inteiros para trás (`back`), o mês atual até hoje incluído. */
const REPORT_SHORTCUTS = [
  { key: "thisMonth", back: 0 },
  { key: "lastMonth", back: 1 },
  { key: "m3", back: 2 },
  { key: "m6", back: 5 },
  { key: "m12", back: 11 },
  { key: "year", back: 0 },
] as const;

type ShortcutKey = (typeof SHORTCUTS)[number]["key"] | (typeof REPORT_SHORTCUTS)[number]["key"];

/** Hoje no fuso da unidade; o relógio entra por `now` para o teste fixá-lo. */
export const todayInUnit = (now: () => Date = () => new Date()) => now().toLocaleDateString("sv-SE", { timeZone: DEFAULT_TZ });

const shift = (iso: string, days: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** Início e fim de cada atalho: "7 dias" é hoje menos 6 dias até hoje; "Hoje" e "Ontem" valem um dia. */
export function shortcutRange(key: ShortcutKey, today: string): [string, string] {
  const report = REPORT_SHORTCUTS.find((x) => x.key === key);
  if (report) {
    const [y, m] = today.split("-").map(Number);
    const first = (back: number) => new Date(Date.UTC(y, m - 1 - back, 1)).toISOString().slice(0, 10);
    if (key === "lastMonth") return [first(1), shift(first(0), -1)];
    return [key === "year" ? `${y}-01-01` : first(report.back), today];
  }
  const s = SHORTCUTS.find((x) => x.key === key)!;
  const end = shift(today, -s.back);
  return [shift(end, -(s.days - 1)), end];
}

const CHIP =
  "min-h-11 rounded-full border border-input bg-card px-3 text-sm hover:bg-surface-soft aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Filtro de período único (RNF-51): atalhos e "Escolher datas". Grava `from` e `to` no endereço pelo `onChange`.
 * `variant="report"` troca os atalhos pelos dos relatórios; sem período, vale "6 Meses", o mesmo padrão do servidor.
 */
export function PeriodFilter({ from, to, onChange, now, variant }: { from: string; to: string; onChange: (from: string, to: string) => void; now?: () => Date; variant?: "report" }) {
  const { t } = useTranslation();
  const today = todayInUnit(now);
  const shortcuts: readonly { key: ShortcutKey }[] = variant === "report" ? REPORT_SHORTCUTS : SHORTCUTS;
  const match = shortcuts.find((s) => shortcutRange(s.key, today).join() === `${from},${to}`)?.key;
  const [custom, setCustom] = useState(Boolean(from || to) && !match);
  const current = variant === "report" && !from && !to && !custom ? "m6" : match;
  const bad = from && to && to < from ? t("query.periodInvalid") : undefined;
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium text-muted-foreground">{t("query.period")}</legend>
      <div className="flex flex-wrap gap-2">
        {shortcuts.map((s) => (
          <button
            key={s.key}
            type="button"
            aria-pressed={current === s.key}
            onClick={() => {
              setCustom(false);
              onChange(...shortcutRange(s.key, today));
            }}
            className={CHIP}
          >
            {t(`query.periods.${s.key}`)}
          </button>
        ))}
        <button type="button" aria-pressed={custom} onClick={() => setCustom(true)} className={CHIP}>
          {t("query.periods.custom")}
        </button>
      </div>
      {custom && (
        <div className="flex flex-wrap gap-2">
          <label className="flex flex-col gap-1 text-sm">
            {t("query.periodFrom")}
            <DateField value={from} aria-invalid={bad ? true : undefined} onChange={(e) => onChange(e.target.value, to)} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {t("query.periodTo")}
            <DateField value={to} aria-invalid={bad ? true : undefined} onChange={(e) => onChange(from, e.target.value)} />
          </label>
          {bad && (
            <p role="alert" className="w-full text-xs text-danger-foreground">
              {bad}
            </p>
          )}
        </div>
      )}
    </fieldset>
  );
}
