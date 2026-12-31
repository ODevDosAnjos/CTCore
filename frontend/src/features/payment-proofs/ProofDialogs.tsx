import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { EMPTY_REASON, reasonBody, reasonValid } from "@/features/reasons/reasons";
import { useToast } from "@/components/ui/toast";
import { PaymentReturnNotice } from "@/features/payments/ReturnNotice";
import { ModalityDialog } from "@/features/students/ModalityPickers";
import { formatCurrency } from "@/lib/format";
import type { PaymentProof } from "./types";
import { confirmProof, refuseProof } from "./usePaymentProofs";

type Props = { proof: PaymentProof; onClose: () => void; onDone: () => void };

// RN-COB-13: Confirmar vira pagamento com recibo; o e-mail do recibo é opção da gestão (padrão marcado, como no balcão).
export function ConfirmProofDialog({ proof, onClose, onDone }: Props) {
  const { t } = useTranslation();
  const toast = useToast();
  const [sendReceipt, setSendReceipt] = useState(true);
  const number = useRef(0);
  return (
    <ModalityDialog
      title={t("paymentProofs.confirm.title")}
      effect={t("paymentProofs.confirm.effect")}
      state="ready"
      submitLabel={t("paymentProofs.confirm.submit")}
      canSubmit
      work={async () => {
        number.current = (await confirmProof(proof.id, sendReceipt)).payment.receipt.number;
      }}
      onClose={onClose}
      onDone={() => {
        toast.success(t("paymentProofs.confirm.done", { number: number.current }));
        onDone();
      }}
      errorPrefix="paymentProofs.errors."
    >
      {() => (
        <>
          <p className="break-words text-sm font-medium">{t("paymentProofs.confirm.who", { student: proof.studentName, reference: proof.reference, amount: formatCurrency(proof.amountCents) })}</p>
          <PaymentReturnNotice chargeIds={[proof.chargeId]} />
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" className="size-5" checked={sendReceipt} onChange={(e) => setSendReceipt(e.target.checked)} />
            {t("paymentProofs.confirm.sendReceipt")}
          </label>
        </>
      )}
    </ModalityDialog>
  );
}

// RN-COB-13: Recusar exige motivo (3 a 200); o aluno recebe o motivo por e-mail e a cobrança volta a aberta.
export function RefuseProofDialog({ proof, onClose, onDone }: Props) {
  const { t } = useTranslation();
  const toast = useToast();
  const [reason, setReason] = useState(EMPTY_REASON);
  return (
    <ModalityDialog
      title={t("paymentProofs.refuse.title")}
      effect={t("paymentProofs.refuse.effect")}
      state="ready"
      submitLabel={t("paymentProofs.refuse.submit")}
      submitAriaLabel={t("paymentProofs.refuse.submitLabel")}
      canSubmit={reasonValid(reason)}
      reason={{ label: t("paymentProofs.refuse.reason"), value: reason, onChange: setReason, context: "REFUSE_PROOF" }}
      work={() => refuseProof(proof.id, reasonBody(reason))}
      onClose={onClose}
      onDone={() => {
        toast.success(t("paymentProofs.refuse.done"));
        onDone();
      }}
      errorPrefix="paymentProofs.errors."
    >
      {() => <p className="break-words text-sm font-medium">{t("paymentProofs.confirm.who", { student: proof.studentName, reference: proof.reference, amount: formatCurrency(proof.amountCents) })}</p>}
    </ModalityDialog>
  );
}
