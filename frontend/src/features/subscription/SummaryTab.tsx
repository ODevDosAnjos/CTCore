import { useTranslation } from "react-i18next";
import { Card } from "@/components/Card";
import { Badge } from "@/components/ui/badge";
import { toneOf } from "@/components/ui/status-tone";
import { formatCurrency, formatDate } from "@/lib/format";
import { SubscriptionPane } from "./SubscriptionPane";
import type { Discount } from "./useSubscription";

// RF-ASS-01 · Resumo: situação, desconto e previsão da próxima fatura. A assinatura é um valor só, com toda a equipe (RN-ASS-20).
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
          {v.nextInvoice && (
            <Card heading="h2" title={t("subscription.summary.forecastTitle")}>
              <dl className="flex flex-col gap-1 text-sm">
                <Line label={t("subscription.summary.base")} value={formatCurrency(v.nextInvoice.baseCents)} />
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
