import { useTranslation } from "react-i18next";
import { addDays } from "@/features/agenda/agendaDates";
import { formatCurrency, formatDate } from "@/lib/format";

export interface ChargePeriodFields {
  /** Primeiro dia coberto e o primeiro já não coberto; nulos fora da mensalidade. */
  periodStart: string | null;
  periodEnd: string | null;
  /** RN-PLA-10: dias cobrados à parte e quanto deles está no valor. */
  proratedDays: number;
  proratedCents: number;
}

/** "Período: 05/04 a 11/04" e, quando há, "Dias até o vencimento (7): R$ 37,33". Sem período (taxa, avulsa, parcela), nada. */
export function ChargePeriod({ charge, days = true }: { charge: ChargePeriodFields; days?: boolean }) {
  const { t } = useTranslation();
  const short = (iso: string) => formatDate(iso).slice(0, 5);
  if (!charge.periodStart || !charge.periodEnd) return null;
  return (
    <>
      <span className="block text-muted-foreground">{t("charges.period.range", { from: short(charge.periodStart), to: short(addDays(charge.periodEnd, -1)) })}</span>
      {days && charge.proratedDays > 0 && (
        <span className="block text-muted-foreground">{t("charges.period.daysValue", { count: charge.proratedDays, value: formatCurrency(charge.proratedCents) })}</span>
      )}
    </>
  );
}
