import { useId, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { formatMoney } from "@/components/fields/masks";
import { Modal } from "@/components/Modal";
import { ReasonSelect } from "@/components/ReasonSelect";
import { EMPTY_REASON, reasonBody, reasonValid } from "@/features/reasons/reasons";
import { EmptyState, ForbiddenState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { SummaryBox } from "@/components/ui/summary-box";
import { ApiError } from "@/lib/api";
import { monthLabel, previousMonthLabel, untilMonth, valueText } from "./benefitFormat";
import type { BenefitRow } from "./useBenefits";
import { endBenefit } from "./useGrantBenefit";
import { ActionError } from "@/components/errors/ActionError";

type Outcome = "form" | "error" | "forbidden" | "gone";

// RF-BEN-03: encerrar o benefício com motivo. O servidor decide (400 no campo, 403, 409 se já encerrado por outra pessoa); a barreira é dele.
// Aberta pela edição, "Voltar" chama `onBack` e reabre a janela de editar (D8).
export function EndBenefitDialog({ benefit, onClose, onDone, onBack }: { benefit: BenefitRow; onClose: () => void; onDone: () => void; onBack?: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const k = "benefits.end.";
  const formId = useId();
  const [reason, setReason] = useState(EMPTY_REASON);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>("form");
  const [failure, setFailure] = useState<unknown>(null);
  const [fieldError, setFieldError] = useState<string>();
  const valid = reasonValid(reason);
  const canSubmit = valid && !busy;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setFieldError(undefined);
    try {
      await endBenefit(benefit.id, reasonBody(reason));
      toast.success(t("benefits.ended"));
      onDone();
      onClose();
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      if (status === 400 && err instanceof ApiError && err.fields.length) setFieldError(err.fields[0].message);
      else if (status === 403) setOutcome("forbidden");
      else if (status === 409) {
        setOutcome("gone");
        onDone();
      } else {
        setFailure(err);
        setOutcome("error");
      }
    } finally {
      setBusy(false);
    }
  }

  const base = t(benefit.type === "PERCENT" ? `${k}summaryPercent` : `${k}summaryAmount`, { student: benefit.student.name, modality: benefit.modality.name, value: valueText(benefit) });
  const summary = benefit.validUntil ? t(`${k}summaryUntil`, { summary: base, month: untilMonth(benefit.validUntil) }) : t(`${k}summaryNoDeadline`, { summary: base });

  return (
    <Modal
      open
      size="sm"
      scrim="canvas"
      onOpenChange={(o) => !o && !busy && onClose()}
      title={t(`${k}title`)}
      footer={
        outcome === "form" ? (
          <>
            <Button type="button" variant="ghost" className="min-h-11" onClick={onBack ?? onClose}>
              {t(`${k}back`)}
            </Button>
            <Button type="submit" form={formId} variant="dangerSolid" className="min-h-11" disabled={!valid} loading={busy} aria-label={t(`${k}submitLabel`)}>
              {t(`${k}submit`)}
            </Button>
          </>
        ) : undefined
      }
    >
      {outcome === "forbidden" && <ForbiddenState />}
      {outcome === "error" && <ActionError error={failure} action={{ label: t("states.retry"), onClick: () => setOutcome("form") }} />}
      {outcome === "gone" && <EmptyState title={t(`${k}goneTitle`)} text={t(`${k}goneText`)} action={<Button type="button" className="min-h-11" onClick={onClose}>{t("common.close")}</Button>} />}
      {outcome === "form" && (
        <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-3">
          <SummaryBox label={t(`${k}block`)} items={[summary]} />
          <ReasonSelect
            context="END_BENEFIT"
            label={t(`${k}reason`)}
            value={reason}
            onChange={setReason}
            error={fieldError}
            note={t(`${k}note`, { next: monthLabel(benefit.nextChargeMonth), value: formatMoney(benefit.planValueCents), previous: previousMonthLabel(benefit.nextChargeMonth) })}
          />
        </form>
      )}
    </Modal>
  );
}
