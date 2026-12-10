import { useEffect, useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { formatCurrency } from "@/lib/format";
import { CardForm, type CardToken } from "./CardForm";
import { usePaymentStatus, type PaymentStarted } from "./usePortalPayment";

type Props = {
  amountCents: number;
  chargeCount: number;
  /** Pix ligado na unidade: a recusa oferece "Pagar com Pix" (RNF-57). */
  pixOn: boolean;
  /** Tentativa do cartão, depois do envio; sem ela, o formulário. */
  started?: PaymentStarted;
  /** Final do cartão enviado, mostrado na recusa (vem do formulário, D2). */
  last4?: string;
  /** Envio em andamento (cartão ou Pix). */
  busy: boolean;
  /** Erro do servidor ao iniciar (texto já traduzido). */
  failure?: string;
  onPay: (card: CardToken) => void;
  onBack: () => void;
  onTryAnother: () => void;
  onPix: () => void;
  onClose: () => void;
  /** Pagamento aprovado: o Financeiro recarrega. Chamado uma vez. */
  onConfirmed?: () => void;
  now?: () => number;
};

// RF-PAG-04 (issue 100): passos do cartão na janela "Pagar": formulário, confirmando (consulta a cada 5 s, D4), confirmado e recusado (D5 a D7).
// A situação vem só do servidor, que consulta o provedor (RN-PAG-10).
export function CardPayment({ amountCents, chargeCount, pixOn, started, last4, busy, failure, onPay, onBack, onTryAnother, onPix, onClose, onConfirmed, now }: Props) {
  const { t } = useTranslation();
  const formId = useId();
  const seen = usePaymentStatus(started?.id ?? "", started?.status === "CREATED");
  const status = seen?.status ?? started?.status;
  const phase = !started ? "form" : status === "APPROVED" ? "confirmed" : status === "CREATED" ? "confirming" : "refused";
  const value = formatCurrency(amountCents);
  const told = useRef(false);

  useEffect(() => {
    if (phase !== "confirmed" || told.current) return;
    told.current = true;
    onConfirmed?.();
  }, [phase, onConfirmed]);

  const footer =
    phase === "form" ? (
      <>
        <Button type="button" variant="outline" className="min-h-11" onClick={onBack} disabled={busy}>
          {t("portalCardPayment.back")}
        </Button>
        <Button type="submit" form={formId} className="min-h-11" loading={busy}>
          {t("portalCardPayment.pay", { value })}
        </Button>
      </>
    ) : phase === "refused" ? (
      // Três botões: no celular quebram em duas linhas em vez de sair da tela.
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" className="min-h-11" onClick={onClose} disabled={busy}>
          {t("portalCardPayment.later")}
        </Button>
        {pixOn && (
          <Button type="button" variant="outline" className="min-h-11" loading={busy} onClick={onPix}>
            {t("portalCardPayment.payPix")}
          </Button>
        )}
        <Button type="button" className="min-h-11" onClick={onTryAnother} disabled={busy}>
          {t("portalCardPayment.tryAnother")}
        </Button>
      </div>
    ) : (
      <Button type="button" className="min-h-11" onClick={onClose}>
        {t("portalCardPayment.close")}
      </Button>
    );

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={t("portalCardPayment.title")} size="md" fullOnMobile footer={footer}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <span className="text-sm text-muted-foreground">{t("portalCardPayment.total")}</span>
          <span className="font-heading text-4xl font-semibold">{value}</span>
        </div>
        {failure && (
          <p role="alert" className="text-sm text-danger-foreground">
            {failure}
          </p>
        )}
        {phase === "form" && <CardForm id={formId} onToken={onPay} now={now} />}
        {phase === "confirming" && (
          <div role="status" className="flex flex-col gap-2">
            <p className="font-heading text-2xl font-semibold">{t("portalCardPayment.confirmingTitle")}</p>
            <p>{t("portalCardPayment.confirmingText")}</p>
          </div>
        )}
        {phase === "confirmed" && (
          <div role="status" className="flex flex-col gap-2">
            <p className="font-heading text-2xl font-semibold">{t("portalCardPayment.confirmedTitle")}</p>
            <p>{t("portalCardPayment.confirmedText", { value })}</p>
          </div>
        )}
        {phase === "refused" && (
          <div role="alert" className="flex flex-col gap-2">
            <p className="font-heading text-2xl font-semibold">{t("portalCardPayment.refusedTitle")}</p>
            <p>{t("portalCardPayment.stillOpen", { count: chargeCount })}</p>
            <p>{t(pixOn ? "portalCardPayment.refusedText" : "portalCardPayment.refusedTextNoPix", { last4 })}</p>
          </div>
        )}
        <p className="text-sm text-muted-foreground">{t("portalPayment.processor")}</p>
      </div>
    </Modal>
  );
}
