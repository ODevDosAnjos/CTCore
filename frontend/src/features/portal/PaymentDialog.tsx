import { useId, useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { Modal } from "@/components/Modal";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { goToCheckout } from "@/lib/checkout";
import { formatCurrency, formatDate } from "@/lib/format";
import { ReturnNotice } from "@/features/payments/ReturnNotice";
import { BoletoNotice } from "./BoletoNotice";
import { PaymentReviewNotice } from "./PaymentReviewNotice";
import { PixProofDialog } from "./PixProofDialog";
import { startPayment, usePaymentOptions, type PaymentOptions } from "./usePortalPayment";
import { ActionError } from "@/components/errors/ActionError";

type Props = {
  chargeIds: string[];
  onClose: () => void;
  /** Depois de enviar comprovante ou descobrir que a cobrança deixou de estar aberta: o Financeiro recarrega. */
  onChanged?: () => void;
  /** Visão da família: cada linha leva o nome do filho (D8). */
  showStudent?: boolean;
  /** Nome das cobranças ("A e B"), para a janela do Pix na chave no celular. */
  description?: string;
};

// RF-PAG-02 (issue 98, 1005): janela "Pagar" das cobranças escolhidas, da mesma unidade. Total único do servidor, sem taxa (RN-PAG-05); o meio é escolhido
// na página do provedor (RN-PAG-04). Com o pagamento online fora, é a janela do Pix na chave (RN-PAG-17, D5). Abaixo de 640 px é página cheia.
export function PaymentDialog(props: Props) {
  const { state, reload } = usePaymentOptions(props.chargeIds);
  if (state.status === "ready" && !state.data.online) return <PixProofDialog chargeIds={props.chargeIds} onClose={props.onClose} onSent={props.onChanged} description={props.description} returns={state.data.returns} showStudent={props.showStudent} />;
  return <OnlineDialog {...props} state={state} reload={reload} />;
}

function OnlineDialog({ chargeIds, onClose, onChanged, showStudent, state, reload }: Props & ReturnType<typeof usePaymentOptions>) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const formId = useId();
  // D2: a chave de idempotência nasce com a janela; tentar de novo na mesma janela devolve a mesma tentativa.
  const [key] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ReactNode>();
  const [gone, setGone] = useState(false);
  const data: PaymentOptions | undefined = state.status === "ready" && !gone ? state.data : undefined;
  const value = formatCurrency(data?.totalCents ?? 0);
  const held = data?.charges.filter((c) => c.paymentUnderReview) ?? [];

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setFailure(undefined);
    try {
      const started = await startPayment(key, chargeIds);
      onClose();
      // Sem link (já paga por esta tentativa), a volta mostra a situação.
      if (started.result === "WAITING" && started.checkoutUrl) goToCheckout(started.checkoutUrl, navigate);
      else navigate(`/portal/financeiro?pagamento=${started.id}`);
    } catch (err) {
      const error = err instanceof ApiError ? err : null;
      if (error?.status === 409) {
        setGone(true);
        onChanged?.();
      } else {
        const key = `portalPayment.errors.${error?.status === 403 ? "403" : (error?.code ?? "generic")}`;
        setFailure(i18n.exists(key) ? t(key) : <ActionError plain error={err} />);
      }
      setBusy(false);
    }
  }

  const footer = data ? (
    <>
      <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>
        {t("common.cancel")}
      </Button>
      <Button type="submit" form={formId} className="min-h-11" loading={busy}>
        {t("portalPayment.submit", { value })}
      </Button>
    </>
  ) : undefined;

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={t("portalPayment.title")} size="md" fullOnMobile footer={footer}>
      {state.status === "loading" && <LoadingState text={t("portalPayment.loading")} />}
      {state.status === "forbidden" && <ForbiddenState />}
      {state.status === "error" && <ErrorState onRetry={reload} />}
      {state.status === "notFound" && <EmptyState title={t("portalPayment.notFound")} />}
      {state.status === "badSelection" && <EmptyState title={t("portalPayment.badSelectionTitle")} text={t("portalPayment.badSelectionText")} />}
      {(state.status === "notPayable" || gone) && <EmptyState title={t("portalPayment.notPayableTitle")} text={t("portalPayment.notPayableText")} />}
      {data && (
        <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-4">
          <ul aria-label={t("portalPayment.charges")} className="flex flex-col gap-1 text-sm">
            {data.charges.map((c) => (
              <li key={c.chargeId} className="flex flex-wrap justify-between gap-x-3">
                <span className="break-words">{[c.referenceLabel, showStudent ? c.studentName : null, formatDate(c.dueOn)].filter(Boolean).join(" · ")}</span>
                <span>{formatCurrency(c.amountCents)}</span>
              </li>
            ))}
          </ul>
          <div className="flex flex-col gap-1">
            <span className="text-sm text-muted-foreground">{t("portalPayment.total")}</span>
            <span className="font-heading text-4xl font-semibold">{value}</span>
          </div>
          <ReturnNotice returns={data.returns} moment="onPayment" showStudent={showStudent} />
          {held.length > 0 && <PaymentReviewNotice of={data.charges.length > 1 ? held.map((c) => c.referenceLabel).join(", ") : undefined} />}
          {data.pendingBoleto && <BoletoNotice boleto={data.pendingBoleto} text="boleto.payAgain" />}
          {failure && (
            <div role="alert" className="text-sm text-danger-foreground">
              {failure}
            </div>
          )}
          <p className="text-sm text-muted-foreground">{t("portalPayment.processor")}</p>
        </form>
      )}
    </Modal>
  );
}
