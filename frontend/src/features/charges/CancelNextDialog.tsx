import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { ReasonSelect } from "@/components/ReasonSelect";
import { Modal } from "@/components/Modal";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { EMPTY_REASON, reasonBody, reasonValid } from "@/features/reasons/reasons";
import { formatCurrency, formatDate } from "@/lib/format";
import { NO_FAILURE, failureOf, type Failure } from "./CancelChargeDialog";
import type { PreviewLine } from "./types";
import { cancelNext } from "./useChargePreview";

// RN-COB-02, RN-COB-10: cancela a próxima mensalidade antes de gerar; motivo obrigatório (até 200). Envia o vencimento mostrado para duas pessoas não cancelarem duas.
export function CancelNextDialog({ line, onClose, onDone }: { line: PreviewLine; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [reason, setReason] = useState(EMPTY_REASON);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Failure>(NO_FAILURE);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!reasonValid(reason)) {
      setErr({ fields: { reason: t("reasons.required") }, form: "" });
      return;
    }
    setBusy(true);
    setErr(NO_FAILURE);
    try {
      await cancelNext(line.studentId, line.modalityRowId, reasonBody(reason), line.dueOn);
      toast.success(t("charges.preview.cancel.done"));
      onDone();
      onClose();
    } catch (x) {
      setErr(failureOf(x, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onOpenChange={(o) => !o && !busy && onClose()} title={t("charges.preview.cancel.title")}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-3">
        <p>{t("charges.preview.cancel.summary", { student: line.student, modality: line.modality, amount: formatCurrency(line.amountCents), date: formatDate(line.dueOn) })}</p>
        <p className="text-sm text-muted-foreground">{t("charges.preview.cancel.effect")}</p>
        {err.form && (
          <Banner tone="danger">{err.form}</Banner>
        )}
        <ReasonSelect context="CANCEL_CHARGE" label={t("charges.actions.reason")} value={reason} onChange={setReason} error={err.fields.reason} textError={err.fields.reasonText} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>
            {t("common.back")}
          </Button>
          <Button type="submit" className="min-h-11" loading={busy} aria-label={t("charges.preview.cancel.submitLabel")}>
            {t("charges.preview.cancel.submit")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
