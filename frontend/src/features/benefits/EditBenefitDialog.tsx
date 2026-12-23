import { useState } from "react";
import { useTranslation } from "react-i18next";
import { formatMoney } from "@/components/fields/masks";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { ModalityDialog, ReadOnlyField } from "@/features/students/ModalityPickers";
import { BenefitSummary, BenefitTermsFields, draftBody, draftOf, draftReady, draftType, draftValue } from "./BenefitTerms";
import { EndBenefitDialog } from "./EndBenefitDialog";
import type { BenefitRow } from "./useBenefits";
import { updateBenefit, useBenefitPreview } from "./useGrantBenefit";

// RF-BEN-03 (RN-BEN-03): editar tipo, valor, validade e motivo; aluno, unidade, modalidade e plano só para leitura. Vale a partir da próxima cobrança gerada.
// "Encerrar benefício" troca esta janela pela de encerrar, e "Voltar" de lá a reabre (RNF-59: nunca uma janela sobre outra).
export function EditBenefitDialog({ benefit, onClose, onDone }: { benefit: BenefitRow; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const k = "benefits.grant.";
  const [draft, setDraft] = useState(() => draftOf(benefit));
  const [ending, setEnding] = useState(false);
  const planCents = benefit.planValueCents;
  const preview = useBenefitPreview(benefit.student.id, benefit.modalityRowId, draftType(draft), draftValue(draft, planCents));

  if (ending) return <EndBenefitDialog benefit={benefit} onClose={onClose} onDone={onDone} onBack={() => setEnding(false)} />;

  return (
    <ModalityDialog
      title={t("benefits.edit.title")}
      state="ready"
      size="md"
      scrim="canvas"
      cancelLabel={t("benefits.edit.cancel")}
      cancelVariant="secondary"
      submitLabel={t("benefits.edit.submit")}
      canSubmit={preview.status === "ready" && draftReady(draft, planCents)}
      errorPrefix="benefits.edit.errors."
      footerNote={
        <Button writes type="button" variant="danger" className="min-h-11" aria-label={t("benefits.edit.endLabel")} onClick={() => setEnding(true)}>
          {t("benefits.edit.end")}
        </Button>
      }
      work={() => updateBenefit(benefit.id, draftBody(draft, planCents))}
      onClose={onClose}
      onDone={() => {
        toast.success(t("benefits.updated"));
        onDone();
      }}
    >
      {(errors) => (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <ReadOnlyField label={t(`${k}student`)} value={benefit.student.name} />
            <ReadOnlyField label={t(`${k}unit`)} value={benefit.unit.name} />
            <ReadOnlyField label={t(`${k}modality`)} value={benefit.modality.name} />
            <ReadOnlyField label={t(`${k}plan`)} value={t(`${k}planValue`, { plan: benefit.plan.name, value: formatMoney(planCents) })} />
          </div>
          <BenefitTermsFields draft={draft} onChange={setDraft} planCents={planCents} errors={errors} />
          <BenefitSummary preview={preview} draft={draft} />
        </>
      )}
    </ModalityDialog>
  );
}
