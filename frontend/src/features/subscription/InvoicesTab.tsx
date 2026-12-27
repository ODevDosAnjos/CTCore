import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router";
import { Card } from "@/components/Card";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import type { Tone } from "@/components/ui/status-tone";
import { BoletoNotice } from "@/features/portal/BoletoNotice";
import { PaymentReturn } from "@/features/portal/PaymentReturn";
import { api, ApiError } from "@/lib/api";
import { goToCheckout } from "@/lib/checkout";
import { formatCurrency, formatDate } from "@/lib/format";
import { invalidateAll } from "@/lib/queryClient";
import { ReceiptDialog } from "./ReceiptDialog";
import { period, useInvoices, type Invoice, type InvoiceAttempt } from "./useSubscription";
import { ActionError } from "@/components/errors/ActionError";

const TONE: Record<Invoice["status"], Tone> = { OPEN: "warn", PAID: "ok", REFUNDED: "neutral" };

// RF-ASS-02: faturas da mais nova para a mais antiga; "Pagar" nas em aberto (vai à página do provedor, issue 1005), "Recibo" nas pagas.
export function InvoicesTab() {
  const { t } = useTranslation();
  const { status, data, reload } = useInvoices();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const attempt = params.get("pagamento");
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<ReactNode>();
  const [receipt, setReceipt] = useState<Invoice>();
  async function pay(invoice: Invoice) {
    if (busy) return;
    setBusy(invoice.id);
    setError(undefined);
    try {
      // A chave nasce com o clique; o servidor reaproveita o link que ainda vale (RN-PAG-06).
      const started = await api<{ attemptId: string; checkoutUrl: string | null }>(`/subscription/invoices/${invoice.id}/payments`, {
        method: "POST",
        headers: { "Idempotency-Key": crypto.randomUUID() },
      });
      if (started.checkoutUrl) goToCheckout(started.checkoutUrl, navigate);
    } catch (err) {
      const { status, code } = err instanceof ApiError ? err : { status: 0, code: "" };
      if (status === 409) reload();
      else setError(code === "PAYMENT_UNAVAILABLE" ? t("subscription.pay.unavailable") : <ActionError plain error={err} />);
    } finally {
      setBusy(undefined);
    }
  }
  const closeReturn = () => {
    const next = new URLSearchParams(params);
    next.delete("pagamento");
    next.delete("resultado");
    setParams(next, { replace: true });
  };
  if (status === "loading" || status === "idle") return <LoadingState />;
  if (status === "forbidden") return <ForbiddenState />;
  if (!data) return <ErrorState onRetry={reload} />;
  if (data.length === 0) return <EmptyState title={t("subscription.invoices.empty")} text={t("subscription.invoices.emptyText")} />;
  const sorted = [...data].sort((a, b) => b.cycleStart.localeCompare(a.cycleStart));
  return (
    <Card heading="h2" title={t("subscription.invoices.list")}>
      {error && <Banner tone="danger">{error}</Banner>}
      <ul className="flex flex-col divide-y">
        {sorted.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="flex flex-col gap-1 text-sm">
              <span className="font-medium">{period(i)}</span>
              <span className="text-muted-foreground">{i.status === "PAID" && i.paidAt ? t("subscription.invoices.paidAt", { date: formatDate(i.paidAt) }) : t("subscription.invoices.due", { date: formatDate(i.dueDate) })}</span>
              {i.status === "OPEN" && i.boleto && <BoletoNotice boleto={i.boleto} text="boleto.payAgain" />}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-sm font-semibold">{formatCurrency(i.totalCents)}</span>
              <Badge tone={TONE[i.status]}>{t(`subscription.invoices.status.${i.status}`)}</Badge>
              {i.status === "OPEN" && (
                <Button size="sm" aria-label={t("subscription.invoices.payLabel", { period: period(i) })} loading={busy === i.id} onClick={() => void pay(i)}>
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
      {attempt && (
        <PaymentReturn<InvoiceAttempt>
          path={`/subscription/payments/${encodeURIComponent(attempt)}`}
          resultado={params.get("resultado")}
          onClose={closeReturn}
          onPaid={invalidateAll}
          paid={() => <Banner tone="ok">{t("subscription.pay.paid")}</Banner>}
        />
      )}
      {receipt && <ReceiptDialog invoice={receipt} onClose={() => setReceipt(undefined)} />}
    </Card>
  );
}
