import { useState } from "react";
import { useTranslation } from "react-i18next";
import { MoneyField } from "@/components/fields/fields";
import { formatMoney } from "@/components/fields/masks";
import { useToast } from "@/components/ui/toast";
import { ModalityDialog, ReadOnlyField } from "@/features/students/ModalityPickers";
import { MAX_PAYABLE_CENTS, type Payable } from "./types";
import { confirmAmount } from "./usePayables";

// RN-CPG-03: confirma o valor da conta variável em aberto, com o valor anterior como referência; depois dele a conta pode ser paga.
export function ConfirmAmountDialog({ payable, onClose, onDone }: { payable: Payable; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const k = "payables.confirmAmount.";
  const [amount, setAmount] = useState<number | null>(null);

  return (
    <ModalityDialog
      title={t(`${k}title`)}
      state="ready"
      size="sm"
      scrim="canvas"
      cancelLabel={t("common.cancel")}
      submitLabel={t(`${k}submit`)}
      submitAriaLabel={t(`${k}submitLabel`)}
      canSubmit={amount !== null && amount >= 1}
      errorPrefix={`${k}failure.`}
      work={() => confirmAmount(payable.id, amount!)}
      onClose={onClose}
      onDone={() => {
        toast.success(t(`${k}done`));
        onDone();
      }}
    >
      {(errors) => (
        <>
          <ReadOnlyField label={t(`${k}account`)} value={payable.description} />
          {payable.referenceAmountCents !== null && <ReadOnlyField label={t(`${k}reference`)} value={formatMoney(payable.referenceAmountCents)} />}
          <MoneyField label={t(`${k}amount`)} required max={MAX_PAYABLE_CENTS} placeholder={t(`${k}amountPlaceholder`)} error={errors.amountCents} onChange={setAmount} />
        </>
      )}
    </ModalityDialog>
  );
}
