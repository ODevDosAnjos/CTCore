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

type ShortcutKey = (typeof SHORTCUTS)[number]["key"];

/** Hoje no fuso da unidade; o relógio entra por `now` para o teste fixá-lo. */
export const todayInUnit = (now: () => Date = () => new Date()) => now().toLocaleDateString("sv-SE", { timeZone: DEFAULT_TZ });

const shift = (iso: string, days: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** Início e fim de cada atalho: "7 dias" é hoje menos 6 dias até hoje; "Hoje" e "Ontem" valem um dia. */
export function shortcutRange(key: ShortcutKey, today: string): [string, string] {
  const s = SHORTCUTS.find((x) => x.key === key)!;
  const end = shift(today, -s.back);
  return [shift(end, -(s.days - 1)), end];
}

const CHIP =
  "min-h-11 rounded-full border border-input bg-card px-3 text-sm hover:bg-surface-soft aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Filtro de período único (RNF-51): atalhos e "Escolher datas". Grava `from` e `to` no endereço pelo `onChange`. */
export function PeriodFilter({ from, to, onChange, now }: { from: string; to: string; onChange: (from: string, to: string) => void; now?: () => Date }) {
  const { t } = useTranslation();
  const today = todayInUnit(now);
  const current = SHORTCUTS.find((s) => shortcutRange(s.key, today).join() === `${from},${to}`)?.key;
  const [custom, setCustom] = useState(Boolean(from || to) && !current);
  const bad = from && to && to < from ? t("query.periodInvalid") : undefined;
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium text-muted-foreground">{t("query.period")}</legend>
      <div className="flex flex-wrap gap-2">
        {SHORTCUTS.map((s) => (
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
