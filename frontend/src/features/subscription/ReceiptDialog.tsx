import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth/SessionProvider";
import { formatCpfCnpj } from "@/components/fields/masks";
import { formatCurrency, formatDate } from "@/lib/format";
import { Line } from "./SummaryTab";
import { SubscriptionPane } from "./SubscriptionPane";
import { period, type Invoice } from "./useSubscription";

// RF-ASS-03: recibo da fatura paga, com a composição e a forma de pagamento; "Imprimir" usa a impressão do navegador.
export function ReceiptDialog({ invoice, onClose }: { invoice: Invoice; onClose: () => void }) {
  const { t } = useTranslation();
  const { state } = useSession();
  const org = state.status === "ready" ? state.session.links.find((l) => l.id === state.session.activeLinkId)?.organizationName : undefined;
  const method = invoice.paymentMethod ?? "FREE";
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={t("subscription.receipt.title")}
      size="md"
      fullOnMobile
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("common.close")}
          </Button>
          <Button onClick={() => window.print()}>{t("subscription.receipt.print")}</Button>
        </>
      }
    >
      <SubscriptionPane>
        {(v) => (
          <dl className="flex flex-col gap-2 text-sm">
            <Line label={t("subscription.receipt.organization")} value={org ?? ""} />
            <Line label={t("subscription.receipt.holder")} value={v.billing.holderName ?? t("subscription.receipt.notInformed")} />
            <Line label={t("subscription.receipt.document")} value={v.billing.holderDocument ? formatCpfCnpj(v.billing.holderDocument) : t("subscription.receipt.notInformed")} />
            <Line label={t("subscription.receipt.period")} value={period(invoice)} />
            <Line label={t("subscription.receipt.base")} value={formatCurrency(invoice.baseCents)} />
            <Line label={t("subscription.receipt.seats", { count: invoice.seats, price: formatCurrency(invoice.seatUnitCents) })} value={formatCurrency(invoice.seatsCents)} />
            <Line label={t("subscription.receipt.discount")} value={`− ${formatCurrency(invoice.discountCents)}`} />
            <Line label={t("subscription.receipt.total")} value={formatCurrency(invoice.totalCents)} strong />
            <Line label={t("subscription.receipt.method")} value={t(`subscription.receipt.methods.${method}`, { defaultValue: method })} />
            <Line label={t("subscription.receipt.paidAt")} value={invoice.paidAt ? formatDate(invoice.paidAt) : ""} />
          </dl>
        )}
      </SubscriptionPane>
    </Modal>
  );
}
