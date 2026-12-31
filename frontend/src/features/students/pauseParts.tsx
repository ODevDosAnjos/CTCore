import { useTranslation } from "react-i18next";
import { Checkbox } from "@/components/ui/checkbox";
import { formatCurrency, formatDate, todayIso } from "@/lib/format";
import type { ReturnLine } from "@/features/payments/ReturnNotice";
import type { PauseCharge, PauseDecision } from "./types";

const k = "students.pause.";

/** RN-INA-13: a data de volta vai de amanhã até 6 meses, contados de hoje. */
export function returnRange(today = todayIso()) {
  const [y, m, d] = today.split("-").map(Number);
  const iso = (date: Date) => date.toISOString().slice(0, 10);
  // Como o servidor: o dia que não existe no mês de chegada vira o último dele.
  const last = new Date(Date.UTC(y, m - 1 + 7, 0)).getUTCDate();
  return { min: iso(new Date(Date.UTC(y, m - 1, d + 1))), max: iso(new Date(Date.UTC(y, m - 1 + 6, Math.min(d, last)))) };
}

export const inRange = (date: string) => {
  const { min, max } = returnRange();
  return date >= min && date <= max;
};

/** Uma decisão por mensalidade: cancelar, menos as marcadas para manter; quem não pode cancelar mantém todas. */
export const decisions = (charges: PauseCharge[], kept: string[], canCancel: boolean): PauseDecision[] =>
  charges.map((c) => ({ chargeId: c.chargeId, action: !canCancel || kept.includes(c.chargeId) ? "KEEP" : "CANCEL" }));

export function PauseChargeChoices({ charges, kept, onChange, canCancel, names }: { charges: PauseCharge[]; kept: string[]; onChange: (v: string[]) => void; canCancel: boolean; names?: Record<string, string> }) {
  const { t } = useTranslation();
  if (charges.length === 0) return <p className="text-sm text-muted-foreground">{t(`${k}noCharges`)}</p>;
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="text-sm font-medium">{t(`${k}charges`)}</legend>
      <p className="text-xs text-muted-foreground">{t(canCancel ? `${k}chargesHint` : `${k}cannotCancel`)}</p>
      <ul className="flex max-h-48 flex-col overflow-y-auto" tabIndex={0} aria-label={t(`${k}charges`)}>
        {charges.map((c) => (
          <li key={c.chargeId}>
            <Checkbox
              disabled={!canCancel}
              checked={canCancel && !kept.includes(c.chargeId)}
              onChange={(e) => onChange(e.target.checked ? kept.filter((id) => id !== c.chargeId) : [...kept, c.chargeId])}
              label={t(`${k}cancelCharge`, { what: [names?.[c.modalityRowId], c.modality].filter(Boolean).join(" · "), date: formatDate(c.dueOn), amount: formatCurrency(c.amountCents) })}
            />
          </li>
        ))}
      </ul>
    </fieldset>
  );
}

/** O que a volta deve cobrar. Vale com todas as listadas canceladas, que é a conta do servidor. */
export function ReturnForecast({ lines, date }: { lines: ReturnLine[]; date: string }) {
  const { t } = useTranslation();
  const charged = lines.filter((l) => l.outcome === "CHARGED");
  const total = charged.reduce((sum, l) => sum + l.amountCents, 0);
  return (
    <p className="text-sm text-muted-foreground">
      {charged.length === 0
        ? t(`${k}returnNothing`, { date: formatDate(date) })
        : t(`${k}returnCharge`, { date: formatDate(date), amount: formatCurrency(total) })}
    </p>
  );
}
