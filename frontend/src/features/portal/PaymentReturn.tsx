import { useEffect, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { Modal } from "@/components/Modal";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { goToCheckout } from "@/lib/checkout";
import { BoletoNotice } from "./BoletoNotice";
import { usePaymentAttempt, useReturnPhase, type ReturnedAttempt } from "./usePaymentReturn";

type Props<T> = {
  /** Consulta da tentativa (portal ou assinatura). */
  path: string;
  /** `resultado` do endereço: sucesso, falha, pendente ou abandono. */
  resultado: string | null;
  onClose: () => void;
  /** O dinheiro entrou ou já voltou: a tela recarrega. Chamado uma vez. */
  onPaid?: () => void;
  paid: (data: T) => ReactNode;
  /** Relógio; o teste o fixa. */
  now?: () => number;
};

// RF-PAG-02, R14 (issue 1005): volta da página do provedor: "Confirmando o pagamento" e depois "Pago", "Ainda não confirmado" ou "Não concluído".
export function PaymentReturn<T extends ReturnedAttempt>({ path, resultado, onClose, onPaid, paid, now = Date.now }: Props<T>) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data, error, retry } = usePaymentAttempt<T>(path);
  const phase = useReturnPhase(data?.result, !!data?.boleto, resultado);
  const told = useRef(false);

  useEffect(() => {
    if (phase !== "paid" || told.current) return;
    told.current = true;
    onPaid?.();
  }, [phase, onPaid]);

  // O link que ainda vale é reaberto; senão volta à lista, onde "Pagar" cria outro.
  function tryAgain() {
    if (data?.status === "CREATED" && data.checkoutUrl && data.expiresAt && Date.parse(data.expiresAt) > now()) goToCheckout(data.checkoutUrl, navigate);
    else onClose();
  }

  const failed = !!data && phase === "failed";
  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={t("paymentReturn.title")}
      size="md"
      fullOnMobile
      footer={
        <>
          <Button type="button" variant={failed ? "outline" : "primary"} className="min-h-11" onClick={onClose}>
            {t("paymentReturn.close")}
          </Button>
          {failed && (
            <Button type="button" className="min-h-11" onClick={tryAgain}>
              {t("paymentReturn.tryAgain")}
            </Button>
          )}
        </>
      }
    >
      {error === 403 ? (
        <ForbiddenState />
      ) : error === 404 ? (
        <EmptyState title={t("paymentReturn.notFound")} />
      ) : error !== undefined ? (
        <ErrorState onRetry={retry} />
      ) : !data ? (
        <LoadingState text={t("paymentReturn.confirming")} />
      ) : phase === "paid" ? (
        paid(data)
      ) : (
        <div role="status" className="flex flex-col gap-3">
          <p className="font-heading text-2xl font-semibold">{t(`paymentReturn.${phase === "failed" ? "failedTitle" : phase === "waiting" ? "waitingTitle" : "confirming"}`)}</p>
          <p className="text-sm text-muted-foreground">{t(`paymentReturn.${phase === "failed" ? "failedText" : phase === "waiting" ? "waitingText" : "confirmingText"}`)}</p>
          {phase === "waiting" && data.boleto && <BoletoNotice boleto={data.boleto} />}
        </div>
      )}
    </Modal>
  );
}
