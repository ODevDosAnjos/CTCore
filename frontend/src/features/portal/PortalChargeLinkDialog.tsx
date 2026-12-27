import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Button, buttonVariants } from "@/components/ui/button";
import { portalReceiptUrl } from "./usePortalFinance";
import type { usePortalChargeLink } from "./usePortalPayment";

type Props = { link: ReturnType<typeof usePortalChargeLink>; onClose: () => void };

// RN-COB-21 (issue 98, D6): o link "Pagar agora" do e-mail aponta para uma cobrança que não está para pagar: paga (com o recibo), em conferência, encerrada,
// de aluno que a conta não paga ou não encontrada. A cobrança aberta de quem paga abre a janela "Pagar" (PaymentDialog), não esta.
export function PortalChargeLinkDialog({ link, onClose }: Props) {
  const { t } = useTranslation();
  const data = link.status === "ready" ? link.data : undefined;
  const footer = (
    <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>
      {t("portalChargeLink.close")}
    </Button>
  );
  const kind = !data ? null : data.status === "OPEN" ? "notPayer" : data.status === "PAID" ? "paid" : data.status === "IN_REVIEW" ? "review" : "closed";

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={t("portalChargeLink.title")} size="sm" fullOnMobile footer={footer}>
      {(link.status === "loading" || link.status === "idle") && <LoadingState />}
      {link.status === "forbidden" && <ForbiddenState />}
      {link.status === "error" && <ErrorState onRetry={link.reload} />}
      {link.status === "notFound" && <EmptyState title={t("portalChargeLink.notFoundTitle")} text={t("portalChargeLink.notFoundText")} />}
      {data && kind === "paid" && (
        <EmptyState
          title={t("portalChargeLink.paidTitle")}
          text={data.receipt ? t("portalChargeLink.paidText", { number: data.receipt.number }) : undefined}
          action={
            data.receipt && (
              <a className={buttonVariants()} href={portalReceiptUrl(data.receipt.code)} target="_blank" rel="noreferrer">
                {t("portalChargeLink.download")}
              </a>
            )
          }
        />
      )}
      {data && kind && kind !== "paid" && <EmptyState title={t(`portalChargeLink.${kind}Title`)} text={t(`portalChargeLink.${kind}Text`)} />}
    </Modal>
  );
}
