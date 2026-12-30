import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Card } from "@/components/Card";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatCurrency, formatDate } from "@/lib/format";
import { BoletoNotice } from "./BoletoNotice";
import { PaymentDialog } from "./PaymentDialog";
import { PaymentReviewNotice } from "./PaymentReviewNotice";
import type { HomeCharge } from "./usePortalHome";
import type { PendingBoleto } from "./usePortalPayment";

// O Financeiro reduzido passa as cobranças com o boleto e o pagamento em conferência; o Início não os recebe.
type Props = { items: (HomeCharge & { boleto?: PendingBoleto | null; paymentUnderReview?: boolean })[]; onChanged: () => void; heading?: "h2" | "h3"; labelledBy?: string };

// RF-POR-02, RN-POR-04: a cobrança que pede ação em destaque ("Pagar" abre a janela de pagamento, que cai no Pix com comprovante com o online fora; issue 98) ou "Tudo em dia"
// (só no Financeiro reduzido; o Início troca o cartão vazio por uma linha, issue 907).
export function PortalChargeCard({ items, onChanged, heading: level = "h2", labelledBy }: Props) {
  const { t } = useTranslation();
  const [paying, setPaying] = useState<string>();
  const main = items.find((c) => c.canPay) ?? items[0];
  const others = items.filter((c) => c !== main);

  if (!main)
    return (
      <Card heading={level} labelledBy={labelledBy} title={t("portalHome.charges.title")} actions={<Badge tone="ok">{t("portalHome.charges.upToDate")}</Badge>}>
        <Link to="/portal/financeiro" className={`${buttonVariants({ variant: "secondary" })} mt-3 min-h-11 w-full`}>
          {t("portalHome.charges.viewFinance")}
        </Link>
      </Card>
    );

  const month = main.referenceMonth ? formatDate(main.referenceMonth).slice(3) : null;
  const heading = main.modality ? [main.modality.name, month].filter(Boolean).join(" · ") : (main.description ?? t("portalHome.charges.generic"));
  const what = main.description ?? heading;
  return (
    <Card heading={level} labelledBy={labelledBy} title={heading} actions={<StatusBadge status={main.situation} label={t(`portalHome.charges.situation.${main.situation}`)} />}>
      <p className="text-3xl font-semibold">{formatCurrency(main.amountCents)}</p>
      <p className="text-muted-foreground">{t(main.situation === "OVERDUE" ? "portalHome.charges.overdueOn" : "portalHome.charges.dueOn", { date: formatDate(main.dueOn) })}</p>
      {others.length > 0 && <p className="text-muted-foreground">{t("portalHome.charges.alsoOpen", { value: formatCurrency(others.reduce((sum, c) => sum + c.amountCents, 0)) })}</p>}
      {main.paymentUnderReview && <PaymentReviewNotice />}
      {main.boleto && <BoletoNotice boleto={main.boleto} />}
      {main.canPay && (
        <div className="mt-3 flex">
          <Button className="min-h-11 w-full" aria-label={t("portalHome.charges.payItem", { what })} onClick={() => setPaying(main.id)}>
            {t("portalHome.charges.pay")}
          </Button>
        </div>
      )}
      {paying && <PaymentDialog chargeIds={[paying]} onClose={() => setPaying(undefined)} onChanged={onChanged} />}
    </Card>
  );
}
