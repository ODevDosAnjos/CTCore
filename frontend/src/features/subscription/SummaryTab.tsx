import { useTranslation } from "react-i18next";
import { Card } from "@/components/Card";
import { Badge } from "@/components/ui/badge";
import { Stat } from "@/components/ui/stat";
import { toneOf } from "@/components/ui/status-tone";
import { formatCurrency, formatDate } from "@/lib/format";
import { SubscriptionPane } from "./SubscriptionPane";
import type { Discount } from "./useSubscription";

// RF-ASS-01 · Resumo: situação, vagas de Administrador hoje por unidade (o Coordenador nunca é vaga, RN-ASS-21), pico do ciclo, desconto e previsão da próxima fatura.
export function SummaryTab() {
  const { t } = useTranslation();
  const discountText = (d: Discount | null) =>
    d === null
      ? t("subscription.summary.discountNone")
      : `${d.kind === "PERCENT" ? t("subscription.summary.discountPercent", { value: d.value }) : formatCurrency(d.value)} ${
          d.cyclesLeft === null ? t("subscription.summary.discountForever") : t("subscription.summary.discountCycles", { count: d.cyclesLeft })
        }`;
  return (
    <SubscriptionPane>
      {(v) => (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card heading="h2" title={t("subscription.summary.situation")}>
            <div className="flex flex-col gap-2">
              <div>
                <Badge tone={toneOf(v.status)}>{t(`subscription.status.${v.status}`)}</Badge>
              </div>
              {v.cycleStart && v.cycleEnd && <p className="text-sm">{t("subscription.summary.cycle", { start: formatDate(v.cycleStart), end: formatDate(v.cycleEnd) })}</p>}
              {v.courtesyUntil && <p className="text-sm">{t("subscription.summary.courtesy", { date: formatDate(v.courtesyUntil) })}</p>}
            </div>
          </Card>
          <Card heading="h2" title={t("subscription.summary.discountTitle")}>
            <p className="text-sm font-medium">{discountText(v.discount)}</p>
          </Card>
          <Card heading="h2" title={t("subscription.summary.seatsTitle")}>
            <div className="flex flex-col gap-3">
              <Stat label={t("subscription.summary.seatsNow")} value={v.seatsNow ?? 0} note={t("subscription.summary.seatsPeak", { count: v.seatsPeak ?? 0 })} />
              {v.seatList.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("subscription.summary.seatsNone")}</p>
              ) : (
                <ul className="flex flex-col gap-1 text-sm">
                  {v.seatList.map((s, i) => (
                    <li key={`${s.unitId}-${i}`}>{t("subscription.summary.seatRow", { unit: s.unitName, name: s.adminName })}</li>
                  ))}
                </ul>
              )}
              <p className="text-xs text-muted-foreground">{t("subscription.summary.seatsNote")}</p>
            </div>
          </Card>
          {v.nextInvoice && (
            <Card heading="h2" title={t("subscription.summary.forecastTitle")}>
              <dl className="flex flex-col gap-1 text-sm">
                <Line label={t("subscription.summary.base")} value={formatCurrency(v.nextInvoice.baseCents)} />
                <Line
                  label={t("subscription.summary.seats", { count: v.nextInvoice.seats, price: formatCurrency(v.nextInvoice.seatUnitCents) })}
                  value={formatCurrency(v.nextInvoice.seatsCents)}
                />
                <Line label={t("subscription.summary.discount")} value={`− ${formatCurrency(v.nextInvoice.discountCents)}`} />
                <Line label={t("subscription.summary.total")} value={formatCurrency(v.nextInvoice.totalCents)} strong />
              </dl>
              <p className="text-xs text-muted-foreground">{t("subscription.summary.forecastDue", { date: formatDate(v.nextInvoice.dueDate) })}</p>
            </Card>
          )}
        </div>
      )}
    </SubscriptionPane>
  );
}

export function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-3${strong ? " font-semibold" : ""}`}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
