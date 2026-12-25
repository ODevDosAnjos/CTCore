import { useTranslation } from "react-i18next";
import { buttonVariants } from "@/components/ui/button";
import { DEFAULT_TZ, formatCurrency, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { portalReceiptUrl } from "./usePortalFinance";
import type { PaymentStarted } from "./usePortalPayment";

// RF-PAG-06 (issue 102): "Pagamento confirmado" na volta da página do provedor. Valor, meio, data e hora no fuso da unidade (D5), referência de cada cobrança e o
// recibo de cada uma para baixar. Sem taxa (RN-PAG-05) e sem prometer o e-mail (D4).
export function PaymentConfirmed({ started }: { started: PaymentStarted }) {
  const { t } = useTranslation();
  const receipts = started.receipts;
  const rows: [string, string][] = [
    [t("portalPaymentConfirmed.amount"), formatCurrency(started.amountCents)],
  ];
  if (started.method) rows.push([t("portalPaymentConfirmed.method"), t(`portalPayment.methods.${started.method}`)]);
  if (started.paidAt) rows.push([t("portalPaymentConfirmed.paidAt"), formatDateTime(started.paidAt, started.timezone ?? DEFAULT_TZ)]);

  return (
    <div role="status" className="flex flex-col gap-3">
      <p className="font-heading text-2xl font-semibold">{t("portalPaymentConfirmed.title")}</p>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="break-words">{v}</dd>
          </div>
        ))}
        {receipts.length > 0 && (
          <div className="contents">
            <dt className="text-muted-foreground">{t("portalPaymentConfirmed.reference")}</dt>
            <dd className="flex flex-col break-words">
              {receipts.map((r) => (
                <span key={r.code}>{r.reference}</span>
              ))}
            </dd>
          </div>
        )}
      </dl>
      {receipts.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="text-sm text-muted-foreground">{t("portalPaymentConfirmed.receipts")}</span>
          {receipts.map((r) => (
            <a key={r.code} className={cn(buttonVariants({ variant: "outline" }), "min-h-11 self-start")} href={portalReceiptUrl(r.code)} target="_blank" rel="noreferrer">
              {t("portalPaymentConfirmed.download", { number: r.number })}
            </a>
          ))}
        </div>
      )}
      <p>{t("portalPaymentConfirmed.updated")}</p>
    </div>
  );
}
