import { useTranslation } from "react-i18next";
import { buttonVariants } from "@/components/ui/button";
import { DEFAULT_TZ, formatCurrency, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { portalReceiptUrl } from "./usePortalFinance";
import type { PaymentStarted } from "./usePortalPayment";

// RF-PAG-06 (issue 102): "Pagamento confirmado" na volta da página do provedor. Valor, meio, data e hora no fuso da unidade (D5), referência de cada cobrança e o
// recibo de cada uma para baixar. Sem taxa (RN-PAG-05) e sem prometer o e-mail (D4).
// Issue 1187: só diz "Confirmado" com a baixa; o que entrou sem baixa e o que foi devolvido têm texto próprio. O de sem baixa serve antes e depois de a academia
// conferir, porque a resposta não diz se o caso já foi fechado.
export function PaymentConfirmed({ started }: { started: PaymentStarted }) {
  const { t } = useTranslation();
  const receipts = started.receipts;
  const outcome = started.result === "UNDER_REVIEW" ? (receipts.length > 0 ? "reviewPart" : "review") : started.result === "REFUNDED" ? "refunded" : "paid";
  // Fora destes estados, o que entrou pode não ser o valor nem o meio da tentativa.
  const known = ["APPROVED", "DISPUTED", "REFUNDED", "CHARGED_BACK"].includes(started.status);
  const rows: [string, string][] = known ? [[t("portalPaymentConfirmed.amount"), formatCurrency(started.amountCents)]] : [];
  if (known && started.method) rows.push([t("portalPaymentConfirmed.method"), t(`portalPayment.methods.${started.method}`)]);
  if (started.paidAt) rows.push([t("portalPaymentConfirmed.paidAt"), formatDateTime(started.paidAt, started.timezone ?? DEFAULT_TZ)]);

  return (
    <div role="status" className="flex flex-col gap-3">
      <p className="font-heading text-2xl font-semibold">{t(`portalPaymentConfirmed.${outcome}.title`)}</p>
      {outcome !== "paid" && <p>{t(`portalPaymentConfirmed.${outcome}.text`)}</p>}
      {rows.length > 0 && (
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
      )}
      {receipts.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="text-sm text-muted-foreground">{t("portalPaymentConfirmed.receipts")}</span>
          {receipts.map((r) => (
            <a key={r.code} className={cn(buttonVariants({ variant: "outline" }), "min-h-11 self-start")} href={portalReceiptUrl(r.code)} target="_blank" rel="noreferrer">
              {t("portalPaymentConfirmed.download", { number: r.suffix ? `${r.number}-${r.suffix}` : r.number })}
            </a>
          ))}
        </div>
      )}
      {outcome === "paid" && <p>{t("portalPaymentConfirmed.paid.text")}</p>}
    </div>
  );
}
