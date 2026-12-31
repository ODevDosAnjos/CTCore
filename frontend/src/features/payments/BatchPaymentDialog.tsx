import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { BatchErrors } from "@/components/query/BatchErrors";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/components/ui/toast";
import { useReference } from "@/features/charges/ChargeCards";
import type { ChargeRow } from "@/features/charges/types";
import { ModalityDialog } from "@/features/students/ModalityPickers";
import { ReadOnlyFree } from "@/features/subscription/ReadOnlyContext";
import { formatCurrency } from "@/lib/format";
import { PaymentFields } from "./PaymentFields";
import { PaymentReturnNotice } from "./ReturnNotice";
import { localDay, paidAtFor, registerPayments, type PaymentBatchResult, type PaymentMethod } from "./usePayment";

const k = "payments.batch.";

// Issue 1279 (RF-COB-04): um meio, uma data e uma observação para todas as marcadas; tudo ou nada. O requestId nasce com a janela (RNF-12).
// `onStale`: o servidor recusou porque a lista mostrada já não vale; ao fechar, ela é relida.
export function BatchPaymentDialog({ charges, onClose, onDone, onStale }: { charges: ChargeRow[]; onClose: () => void; onDone: () => void; onStale: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const reference = useReference();
  const requestId = useRef(crypto.randomUUID());
  const result = useRef<PaymentBatchResult>(undefined);
  const stale = useRef(false);
  const today = localDay(new Date());
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [day, setDay] = useState(today);
  const [observation, setObservation] = useState("");
  const [sendReceipt, setSendReceipt] = useState(true);
  const dayOk = !!day && day <= today;
  const total = formatCurrency(charges.reduce((sum, c) => sum + c.amountCents, 0));
  const listLabel = t(`${k}charges`);
  // RN-ASS-28: registrar pagamento segue livre com a assinatura em Somente leitura.
  return (
    <ReadOnlyFree>
      <ModalityDialog
        size="sm"
        fullOnMobile
        title={t(`${k}title`)}
        state="ready"
        cancelLabel={t("common.cancel")}
        submitLabel={t("payments.dialog.confirm")}
        submitAriaLabel={t(`${k}submitLabel`)}
        canSubmit={dayOk}
        summary={[t(`${k}total`, { count: charges.length, total })]}
        errorPrefix={`${k}errors.`}
        work={async () => {
          result.current = await registerPayments({
            requestId: requestId.current,
            method,
            sendReceipt,
            ...paidAtFor(day, today),
            ...(observation.trim() ? { observation: observation.trim() } : {}),
            items: charges.map((c) => ({ chargeId: c.id, amountCents: c.amountCents })),
          });
        }}
        onError={(failure) => {
          if (failure.status === 404 || failure.status === 409) stale.current = true;
        }}
        onClose={() => {
          if (stale.current) onStale();
          onClose();
        }}
        onDone={() => {
          const { paid, receipts } = result.current!;
          const queued = receipts.queued ? ` ${t(`${k}queued`, { count: receipts.queued })}` : "";
          const without = receipts.withoutAddress ? ` ${t(`${k}withoutAddress`, { count: receipts.withoutAddress })}` : "";
          toast.success(t(`${k}done`, { count: paid }) + queued + without);
          stale.current = false;
          onDone();
        }}
      >
        {(errors) => (
          <>
            {/* A região rola sozinha e não tem controle dentro: recebe o foco para o teclado rolar. */}
            <div role="region" aria-label={listLabel} tabIndex={0} className="max-h-48 overflow-y-auto rounded-md border bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <ul className="divide-y divide-divider">
                {charges.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <span className="min-w-0">
                      <span className="block font-medium">{c.student.name}</span>
                      <span className="block text-xs text-muted-foreground">{reference(c)}</span>
                    </span>
                    <span className="shrink-0 tabular-nums">{formatCurrency(c.amountCents)}</span>
                  </li>
                ))}
              </ul>
            </div>
            <PaymentReturnNotice chargeIds={charges.map((c) => c.id)} showStudent />
            <PaymentFields
              method={method}
              onMethod={setMethod}
              day={day}
              today={today}
              onDay={setDay}
              dayError={dayOk ? undefined : t("payments.dialog.dayInvalid")}
              observation={observation}
              onObservation={setObservation}
            />
            <Checkbox label={t(`${k}sendReceipt`)} checked={sendReceipt} onChange={(e) => setSendReceipt(e.target.checked)} />
            <BatchErrors errors={errors} />
          </>
        )}
      </ModalityDialog>
    </ReadOnlyFree>
  );
}
