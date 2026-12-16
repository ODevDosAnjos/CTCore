import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Card } from "@/components/Card";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Tone } from "@/components/ui/status-tone";
import { formatCurrency, formatDate } from "@/lib/format";
import { PayInvoiceDialog } from "./PayInvoiceDialog";
import { ReceiptDialog } from "./ReceiptDialog";
import { period, useInvoices, type Invoice } from "./useSubscription";

const TONE: Record<Invoice["status"], Tone> = { OPEN: "warn", PAID: "ok", REFUNDED: "neutral" };

// RF-ASS-02: faturas da mais nova para a mais antiga; "Pagar" nas em aberto, "Recibo" nas pagas.
export function InvoicesTab() {
  const { t } = useTranslation();
  const { status, data, reload } = useInvoices();
  const [paying, setPaying] = useState<Invoice>();
  const [receipt, setReceipt] = useState<Invoice>();
  if (status === "loading" || status === "idle") return <LoadingState />;
  if (status === "forbidden") return <ForbiddenState />;
  if (!data) return <ErrorState onRetry={reload} />;
  if (data.length === 0) return <EmptyState title={t("subscription.invoices.empty")} text={t("subscription.invoices.emptyText")} />;
  const sorted = [...data].sort((a, b) => b.cycleStart.localeCompare(a.cycleStart));
  return (
    <Card heading="h2" title={t("subscription.invoices.list")}>
      <ul className="flex flex-col divide-y">
        {sorted.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="flex flex-col gap-1 text-sm">
              <span className="font-medium">{period(i)}</span>
              <span className="text-muted-foreground">{i.status === "PAID" && i.paidAt ? t("subscription.invoices.paidAt", { date: formatDate(i.paidAt) }) : t("subscription.invoices.due", { date: formatDate(i.dueDate) })}</span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-sm font-semibold">{formatCurrency(i.totalCents)}</span>
              <Badge tone={TONE[i.status]}>{t(`subscription.invoices.status.${i.status}`)}</Badge>
              {i.status === "OPEN" && (
                <Button size="sm" aria-label={t("subscription.invoices.payLabel", { period: period(i) })} onClick={() => setPaying(i)}>
                  {t("subscription.invoices.pay")}
                </Button>
              )}
              {i.status === "PAID" && (
                <Button size="sm" variant="secondary" aria-label={t("subscription.invoices.receiptLabel", { period: period(i) })} onClick={() => setReceipt(i)}>
                  {t("subscription.invoices.receipt")}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {paying && <PayInvoiceDialog invoice={paying} onClose={() => setPaying(undefined)} />}
      {receipt && <ReceiptDialog invoice={receipt} onClose={() => setReceipt(undefined)} />}
    </Card>
  );
}
