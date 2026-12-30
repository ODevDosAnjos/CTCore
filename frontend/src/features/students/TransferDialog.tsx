import { EMPTY_REASON, reasonBody, reasonValid } from "@/features/reasons/reasons";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { formatCurrency } from "@/lib/format";
import { transferModality, useResource } from "./useStudentRecord";
import { classLabel, monthLabel } from "./modalityDialogSummary";
import { combine, ModalityDialog, OtherClasses, PickSelect, ReadOnlyField, useClassChoices, usePlanChoices, type Choice } from "./ModalityPickers";
import type { EnrollmentModality } from "./types";
import { useClassAge } from "./useClassAge";

// R11 (RN-MAT-20, RN-ORG-12, RN-COB-01): leva a modalidade para outra unidade, com turma e plano da unidade nova e o dia de vencimento dela; a mesma linha segue (histórico e graduação ficam).
export function TransferDialog({ studentId, row, onClose, onDone }: { studentId: string; row: EnrollmentModality; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const k = "students.record.enrollment.";
  const units = useResource<{ units: Choice[] }>("/units/reachable");
  const [unit, setUnit] = useState("");
  const [primary, setPrimary] = useState("");
  const [others, setOthers] = useState<string[]>([]);
  const [plan, setPlan] = useState("");
  const [reason, setReason] = useState(EMPTY_REASON);
  const classes = useClassChoices(unit || null, row.modality.id);
  const plans = usePlanChoices(unit || null, row.modality.id);
  // Só informam o resumo e o dia: se falharem, a janela segue (o dia e a linha da mensalidade saem; o servidor usa o dia da unidade).
  const current = usePlanChoices(row.unit.id, row.modality.id);
  const settings = useResource<{ settings: { dueDay: number } }>(unit ? `/units/${unit}` : null);
  const { state, retry } = combine(units, ...(unit ? [classes, plans] : []));
  // RN-MAT-23: na unidade nova, toda turma fora da faixa etária pede confirmação.
  const age = useClassAge({ studentId, primary, others, classes: classes.data?.items ?? [] });
  const unitDay = settings.status === "ready" ? settings.data?.settings.dueDay : undefined;
  const unitName = units.data?.units.find((u) => u.id === unit)?.name ?? "";
  const pickUnit = (id: string) => {
    setUnit(id);
    setPrimary("");
    setOthers([]);
    setPlan("");
  };
  const planOptions = plans.data?.items ?? [];
  const from = current.data?.items.find((p) => p.id === row.plan.id)?.valueCents;
  const to = planOptions.find((p) => p.id === plan)?.valueCents;
  const summary =
    unit && plan
      ? [
          ...(from !== undefined && to !== undefined
            ? [
                t(`${k}transfer.summary.fee`, { from: formatCurrency(from), to: formatCurrency(to), month: monthLabel(t, 1) }),
                t(`${k}transfer.summary.kept`, { previous: monthLabel(t, 0), from: formatCurrency(from), unit: row.unit.name }),
              ]
            : []),
          t(`${k}transfer.summary.notice`, { unit: unitName }),
        ]
      : [];
  return (
    <ModalityDialog
      size="sm"
      title={t(`${k}transfer.title`)}
      effect={t(`${k}transfer.effect`)}
      state={state}
      retry={retry}
      cancelLabel={t("common.cancel")}
      submitLabel={t(`${k}transfer.submit`)}
      canSubmit={!!unit && !!primary && !!plan && !age.pending && reasonValid(reason)}
      summary={summary}
      reason={{ label: t(`${k}reasonLabel`), value: reason, onChange: setReason }}
      work={() =>
        transferModality(studentId, row.id, {
          unitId: unit,
          primaryClassId: primary,
          otherClassIds: others.filter((id) => id !== primary),
          planId: plan,
          ...reasonBody(reason),
          ...age.body,
        })
      }
      onError={(e) => {
        if (e.code === "AGE_RANGE_NOT_CONFIRMED") {
          classes.reload();
          age.reload();
        }
      }}
      onClose={onClose}
      onDone={onDone}
    >
      {(errors) => (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <ReadOnlyField label={t(`${k}readOnlyModality`)} value={row.modality.name} />
            <ReadOnlyField label={t(`${k}transfer.from`)} value={row.unit.name} />
            <PickSelect label={t(`${k}transfer.unit`)} value={unit} onChange={pickUnit} options={(units.data?.units ?? []).filter((u) => u.id !== row.unit.id)} error={errors.unitId} />
          </div>
          {unit && (
            <>
              <PickSelect label={t(`${k}transfer.class`, { unit: unitName })} value={primary} onChange={setPrimary} options={(classes.data?.items ?? []).map((c) => ({ id: c.id, name: classLabel(t, c) }))} error={errors.primaryClassId} />
              <OtherClasses options={classes.data?.items ?? []} primary={primary} value={others} onChange={setOthers} error={errors.otherClassIds} />
              {age.notice}
              <PickSelect
                label={t(`${k}transfer.plan`, { unit: unitName })}
                value={plan}
                onChange={setPlan}
                options={planOptions.map((p) => ({ id: p.id, name: p.valueCents === undefined ? p.name : `${p.name} · ${formatCurrency(p.valueCents)}` }))}
                error={errors.planId}
              />
              {unitDay !== undefined && <p className="text-sm">{t(`${k}transfer.unitDay`, { day: unitDay, unit: unitName })}</p>}
            </>
          )}
        </>
      )}
    </ModalityDialog>
  );
}
