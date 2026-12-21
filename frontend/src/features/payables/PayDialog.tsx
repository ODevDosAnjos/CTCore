import { useState } from "react";
import { useTranslation } from "react-i18next";
import { formatMoney } from "@/components/fields/masks";
import { todayInUnit } from "@/components/query/PeriodFilter";
import { DateField } from "@/components/ui/date-field";
import { Field, Select } from "@/components/ui/field";
import { FileField } from "@/components/ui/file-field";
import { useToast } from "@/components/ui/toast";
import { ModalityDialog, ReadOnlyField } from "@/features/students/ModalityPickers";
import { PAYABLE_METHODS, type Payable } from "./types";
import { payPayable } from "./usePayables";

const RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
const RECEIPT_MAX = 5 * 1024 * 1024;

// RN-CPG-05: paga a conta em aberto pelo valor integral (sem campo de valor), com data (nunca futura), meio e comprovante opcional (D8: tipo e tamanho conferidos aqui só para poupar o envio).
export function PayDialog({ payable, onClose, onDone, now }: { payable: Payable; onClose: () => void; onDone: () => void; now?: () => Date }) {
  const { t } = useTranslation();
  const toast = useToast();
  const k = "payables.pay.";
  const today = todayInUnit(now);
  const [paidOn, setPaidOn] = useState(today);
  const [method, setMethod] = useState("");
  const [file, setFile] = useState<File>();
  const fileError = file && (!RECEIPT_TYPES.includes(file.type) || file.size > RECEIPT_MAX || file.size === 0) ? t(`${k}fileError`) : undefined;

  return (
    <ModalityDialog
      title={t(`${k}title`)}
      state="ready"
      size="sm"
      scrim="canvas"
      cancelLabel={t("common.cancel")}
      submitLabel={t(`${k}submit`)}
      submitAriaLabel={t(`${k}submitLabel`)}
      canSubmit={!!paidOn && paidOn <= today && !!method && !fileError}
      errorPrefix={`${k}failure.`}
      work={() => payPayable(payable.id, { paidOn, method, file })}
      onClose={onClose}
      onDone={() => {
        toast.success(t(`${k}done`));
        onDone();
      }}
    >
      {(errors) => (
        <>
          <ReadOnlyField label={t(`${k}account`)} value={`${payable.description} · ${formatMoney(payable.amountCents)}`} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t(`${k}paidOn`)} required error={errors.paidOn}>
              {(c) => <DateField {...c} iconLeft max={today} value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />}
            </Field>
            <Field label={t(`${k}method`)} required error={errors.method}>
              {(c) => (
                <Select {...c} value={method} onChange={(e) => setMethod(e.target.value)}>
                  <option value="">{t(`${k}choose`)}</option>
                  {PAYABLE_METHODS.map((id) => (
                    <option key={id} value={id}>
                      {t(`payables.methods.${id}`)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
          <Field label={t(`${k}receipt`)} hint={t(`${k}receiptHint`)} error={fileError ?? errors.file}>
            {(c) => <FileField {...c} accept={RECEIPT_TYPES.join(",")} onChange={(e) => setFile(e.target.files?.[0])} />}
          </Field>
        </>
      )}
    </ModalityDialog>
  );
}
