import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Card } from "@/components/Card";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/format";
import { BillingDataCard } from "./BillingDataCard";
import { CancelSubscriptionDialog } from "./CancelSubscriptionDialog";
import { ChangeCardDialog } from "./ChangeCardDialog";
import { SubscriptionPane } from "./SubscriptionPane";
import { addDays } from "./useSubscription";

// RF-ASS-01 · Pagamento: cartão guardado, dados de cobrança do titular e cancelamento.
export function PaymentTab() {
  const { t } = useTranslation();
  const [card, setCard] = useState(false);
  const [cancel, setCancel] = useState(false);
  return (
    <SubscriptionPane>
      {(v) => (
        <div className="flex flex-col gap-4">
          <Card heading="h2" title={t("subscription.payment.methodTitle")}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm">{t(v.card.saved ? "subscription.payment.cardSaved" : "subscription.payment.cardNone")}</p>
              <Button variant="secondary" onClick={() => setCard(true)}>
                {t(v.card.saved ? "subscription.payment.changeCard" : "subscription.payment.addCard")}
              </Button>
            </div>
          </Card>
          <BillingDataCard billing={v.billing} />
          <Card heading="h2" title={t("subscription.payment.cancelTitle")}>
            {v.status === "CLOSED" ? (
              <Banner tone="warn">{t("subscription.payment.closed")}</Banner>
            ) : v.status === "CANCELED" && v.cycleEnd ? (
              <Banner tone="warn">{t("subscription.payment.canceled", { export: formatDate(v.exportUntil ?? addDays(v.cycleEnd, v.exportDays ?? 30)) })}</Banner>
            ) : v.status === "CANCEL_SCHEDULED" && v.cycleEnd ? (
              <Banner tone="warn">{t("subscription.payment.scheduled", { date: formatDate(v.cycleEnd), export: formatDate(v.exportUntil ?? addDays(v.cycleEnd, v.exportDays ?? 30)) })}</Banner>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm">{t("subscription.payment.cancelText")}</p>
                <Button variant="danger" onClick={() => setCancel(true)}>
                  {t("subscription.payment.cancel")}
                </Button>
              </div>
            )}
          </Card>
          {card && <ChangeCardDialog onClose={() => setCard(false)} />}
          {cancel && v.cycleEnd && <CancelSubscriptionDialog accessUntil={v.cycleEnd} exportDays={v.exportDays ?? 30} onClose={() => setCancel(false)} />}
        </div>
      )}
    </SubscriptionPane>
  );
}
