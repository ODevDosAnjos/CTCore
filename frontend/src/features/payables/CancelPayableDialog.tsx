import { useState } from "react";
import { useTranslation } from "react-i18next";
import { formatMoney } from "@/components/fields/masks";
import { useToast } from "@/components/ui/toast";
import { ModalityDialog } from "@/features/students/ModalityPickers";
import { EMPTY_REASON, reasonBody, reasonValid } from "@/features/reasons/reasons";
import { formatDate } from "@/lib/format";
import type { Payable } from "./types";
import { cancelPayable } from "./usePayables";

// RN-CPG-05, RNF-47: cancela a conta em aberto com motivo da lista (ou "Outro" com texto de 3 a 200).
export function CancelPayableDialog({ payable, onClose, onDone }: { payable: Payable; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const k = "payables.cancel.";
  const [reason, setReason] = useState(EMPTY_REASON);
  const line = [payable.description, payable.amountCents === null ? t("payables.toConfirm") : formatMoney(payable.amountCents), t(`${k}due`, { due: formatDate(payable.dueOn) })].join(" · ");

  return (
    <ModalityDialog
      title={t(`${k}title`)}
      state="ready"
      size="sm"
      scrim="canvas"
      cancelLabel={t("common.back")}
      submitLabel={t(`${k}submit`)}
      submitAriaLabel={t(`${k}submitLabel`)}
      submitVariant="dangerSolid"
      canSubmit={reasonValid(reason)}
      errorPrefix={`${k}failure.`}
      summary={[line]}
      reason={{ label: t(`${k}reason`), value: reason, onChange: setReason, context: "CANCEL_PAYABLE" }}
      work={() => cancelPayable(payable.id, reasonBody(reason))}
      onClose={onClose}
      onDone={() => {
        toast.success(t(`${k}done`));
        onDone();
      }}
    >
      {() => <p className="text-sm text-muted-foreground">{t(`${k}note`)}</p>}
    </ModalityDialog>
  );
}
