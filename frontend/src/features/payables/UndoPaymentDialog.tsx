import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "@/components/ui/toast";
import { ModalityDialog } from "@/features/students/ModalityPickers";
import { EMPTY_REASON, reasonBody, reasonValid } from "@/features/reasons/reasons";
import { formatDate } from "@/lib/format";
import { amountText } from "./payableFormat";
import type { Payable } from "./types";
import { undoPayment } from "./usePayables";

// RN-CPG-07: desfaz o pagamento registrado errado, com motivo. Vai o `paidAt` do pagamento que a pessoa viu, sem converter em data (perderia os
// microssegundos): se ele já foi desfeito ou refeito, o servidor responde 409 e a lista é recarregada.
export function UndoPaymentDialog({ payable, onClose, onDone }: { payable: Payable; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const k = "payables.undo.";
  const [reason, setReason] = useState(EMPTY_REASON);
  const account = [payable.description, amountText(t, payable)].join(" · ");
  const payment = t(`${k}paid`, { date: formatDate(payable.paidOn!), method: t(`payables.methods.${payable.method}`) });

  return (
    <ModalityDialog
      title={t(`${k}title`)}
      state="ready"
      size="sm"
      scrim="canvas"
      cancelLabel={t("common.cancel")}
      submitLabel={t(`${k}submit`)}
      submitAriaLabel={t(`${k}submitLabel`)}
      canSubmit={reasonValid(reason)}
      errorPrefix={`${k}failure.`}
      summary={[account, payment]}
      reason={{ label: t(`${k}reason`), value: reason, onChange: setReason, context: "UNDO_PAYABLE_PAYMENT" }}
      work={() => undoPayment(payable.id, { paidAt: payable.paidAt, ...reasonBody(reason) })}
      onClose={onClose}
      onError={(failure) => failure.status === 409 && onDone()}
      onDone={() => {
        toast.success(t(`${k}done`));
        onDone();
      }}
    >
      {() => <p className="text-sm text-muted-foreground">{t(`${k}note`)}</p>}
    </ModalityDialog>
  );
}
