import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { BatchErrors } from "@/components/query/BatchErrors";
import { useToast } from "@/components/ui/toast";
import { EMPTY_REASON, reasonBody, reasonValid } from "@/features/reasons/reasons";
import { ModalityDialog } from "@/features/students/ModalityPickers";
import { formatCurrency } from "@/lib/format";
import type { ChargeRow } from "./types";
import { cancelCharges } from "./useChargeActions";

// Issue 799 (RN-COB-10): um motivo para todas as marcadas; tudo ou nada.
export function BatchCancelDialog({ charges, onClose, onDone }: { charges: ChargeRow[]; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const k = "charges.bulk.";
  const [reason, setReason] = useState(EMPTY_REASON);
  const result = useRef({ canceled: 0, alreadyCanceled: 0 });
  const total = formatCurrency(charges.reduce((sum, c) => sum + c.amountCents, 0));
  return (
    <ModalityDialog
      size="sm"
      fullOnMobile
      submitVariant="dangerSolid"
      cancelLabel={t("common.back")}
      title={t(`${k}cancelTitle`)}
      state="ready"
      submitLabel={t(`${k}cancel`)}
      canSubmit={reasonValid(reason)}
      summary={[t(`${k}summary`, { count: charges.length, total }), t("charges.cancel.note")]}
      reason={{ label: t("charges.actions.reason"), value: reason, onChange: setReason, context: "CANCEL_CHARGE" }}
      work={async () => {
        result.current = await cancelCharges(charges.map((c) => c.id), reasonBody(reason));
      }}
      onClose={onClose}
      onDone={() => {
        const { canceled, alreadyCanceled } = result.current;
        const already = alreadyCanceled ? ` ${t(`${k}already`, { count: alreadyCanceled })}` : "";
        toast.success(t(`${k}done`, { count: canceled }) + already);
        onDone();
      }}
      errorPrefix={`${k}errors.`}
    >
      {(errors) => <BatchErrors errors={errors} />}
    </ModalityDialog>
  );
}
