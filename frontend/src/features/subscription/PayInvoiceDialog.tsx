import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { Checkbox } from "@/components/ui/checkbox";
import { CardForm } from "@/features/portal/CardForm";
import { ApiError, api } from "@/lib/api";
import { formatCurrency } from "@/lib/format";
import { Line } from "./SummaryTab";
import { period, type Invoice } from "./useSubscription";

type Method = "CREDIT_CARD" | "PIX" | "BOLETO";
type Result = { status: "PAID" | "PENDING" | "REFUSED"; pixCode: string | null };
const METHODS: Method[] = ["CREDIT_CARD", "PIX", "BOLETO"];

// RF-ASS-02 (RN-ASS-06): paga a fatura em aberto. A chave de idempotência nasce com a janela: duplo clique ou nova tentativa devolve a mesma tentativa;
// só depois de recusa ou erro ela troca. Os dados do cartão ficam no CardForm; aqui só chega o código de uso único.
export function PayInvoiceDialog({ invoice, onClose }: { invoice: Invoice; onClose: () => void }) {
  const { t } = useTranslation();
  const formId = useId();
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [method, setMethod] = useState<Method>("CREDIT_CARD");
  const [renew, setRenew] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<Result>();
  const value = formatCurrency(invoice.totalCents);

  async function pay(cardToken?: string) {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      const body = method === "CREDIT_CARD" ? { method, cardToken, renewAutomatically: renew } : { method };
      const res = await api<Result>(`/subscription/invoices/${invoice.id}/payments`, { method: "POST", body, headers: { "Idempotency-Key": key } });
      if (res.status === "REFUSED") setKey(crypto.randomUUID());
      setResult(res);
    } catch (err) {
      setKey(crypto.randomUUID());
      setError(t(err instanceof ApiError && err.status === 503 ? "subscription.pay.unavailable" : "subscription.pay.generic"));
    } finally {
      setBusy(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    void pay();
  }

  const finished = result && result.status !== "REFUSED";
  const footer = finished ? (
    <Button onClick={onClose}>{t("subscription.pay.done")}</Button>
  ) : (
    <>
      <Button variant="secondary" onClick={onClose}>
        {t("common.cancel")}
      </Button>
      <Button type="submit" form={formId} loading={busy}>
        {method === "CREDIT_CARD" ? t("subscription.pay.cardPay", { value }) : t("subscription.pay.generate", { method: t(`subscription.pay.methods.${method}`) })}
      </Button>
    </>
  );

  return (
    <Modal open onOpenChange={(o) => !o && !busy && onClose()} title={t("subscription.pay.title")} size="md" fullOnMobile footer={footer}>
      {finished ? (
        <div className="flex flex-col gap-3">
          <Banner tone={result.status === "PAID" ? "ok" : "info"}>{t(result.status === "PAID" ? "subscription.pay.paid" : "subscription.pay.pending")}</Banner>
          {result.pixCode && (
            <div className="flex flex-col gap-1 text-sm">
              <span className="text-muted-foreground">{t("subscription.pay.pixCode")}</span>
              <code className="break-all">{result.pixCode}</code>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">{period(invoice)}</p>
          <dl className="flex flex-col gap-1 text-sm">
            <Line label={t("subscription.receipt.base")} value={formatCurrency(invoice.baseCents)} />
            <Line label={t("subscription.receipt.seats", { count: invoice.seats, price: formatCurrency(invoice.seatUnitCents) })} value={formatCurrency(invoice.seatsCents)} />
            {invoice.discountCents > 0 && <Line label={t("subscription.receipt.discount")} value={`− ${formatCurrency(invoice.discountCents)}`} />}
          </dl>
          <p className="font-heading text-3xl font-semibold">{t("subscription.pay.total", { value })}</p>
          {result?.status === "REFUSED" && <Banner tone="danger">{t("subscription.pay.refused")}</Banner>}
          {error && <Banner tone="danger">{error}</Banner>}
          <ChoiceCards legend={t("subscription.pay.method")} columns={2} options={METHODS.map((m) => ({ value: m, label: t(`subscription.pay.methods.${m}`) }))} value={method} onChange={(v) => setMethod(v as Method)} />
          {method === "CREDIT_CARD" ? (
            <>
              <CardForm id={formId} onToken={({ token }) => void pay(token)} />
              <Checkbox label={t("subscription.pay.keepCard")} checked={renew} onChange={(e) => setRenew(e.target.checked)} />
            </>
          ) : (
            <form id={formId} onSubmit={submit} noValidate />
          )}
        </div>
      )}
    </Modal>
  );
}
