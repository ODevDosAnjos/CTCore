import { useFormErrors } from "@/components/fields/useFormErrors";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LIMITS } from "@/lib/limits";
import { MoneyField } from "@/components/fields/fields";
import { formatMoney } from "@/components/fields/masks";
import { LastChange } from "@/components/LastChange";
import { Modal } from "@/components/Modal";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { Field, Input, Select } from "@/components/ui/field";
import { SegmentedChoice } from "@/components/ui/segmented-choice";
import { ApiError } from "@/lib/api";
import { createPlan, updatePlan, usePlanDetail, usePlanImpact, usePlanOptions, type PlanDetail, type PlanFrequency, type PlanInput, type PlanOptions, type PlanRow } from "./usePlans";
import { ActionError } from "@/components/errors/ActionError";

type FieldName = "unit" | "modality" | "ageRange" | "value" | "frequency" | "form";
type Errors = Partial<Record<FieldName, string>>;
// Campo do servidor -> campo da tela.
const FIELD: Record<string, FieldName> = { unitId: "unit", modalityId: "modality", ageRangeId: "ageRange", valueCents: "value", weeklyFrequency: "frequency" };
const FORM_ID = "plan-form";

// RF-PLA-03: criação (sem `plan`) e edição do plano. O nome é gerado da modalidade, frequência e faixa etária (RN-PLA-07); o servidor
// reconfere tudo (alcance, combinação única entre os ativos, regra de outras unidades).
export function PlanFormDialog({ open, plan, onClose, onSaved, onDeactivate }: { open: boolean; plan?: PlanRow; onClose: () => void; onSaved: (saved: PlanRow) => void; onDeactivate?: (plan: PlanRow) => void }) {
  const { t } = useTranslation();
  const options = usePlanOptions(open);
  const detail = usePlanDetail(open ? plan?.id : undefined);
  if (!open) return null;
  const title = t(plan ? "plans.form.editTitle" : "plans.form.newTitle");
  const statuses = [options.status, plan ? detail.status : "ready"];
  const status = statuses.includes("forbidden") ? "forbidden" : statuses.includes("error") || statuses.includes("notFound") ? "error" : statuses.includes("loading") ? "loading" : "ready";
  if (status !== "ready" || !options.options)
    return (
      <Modal open size="lg" onOpenChange={(o) => !o && onClose()} title={title}>
        {status === "forbidden" && <ForbiddenState />}
        {status === "error" && (
          <ErrorState
            onRetry={() => {
              options.retry();
              detail.retry();
            }}
          />
        )}
        {status === "loading" && <LoadingState />}
      </Modal>
    );
  return <Form key={plan?.id ?? "new"} title={title} options={options.options} plan={plan} detail={detail.detail} onClose={onClose} onSaved={onSaved} onDeactivate={onDeactivate} />;
}

function Form({
  title,
  options,
  plan,
  detail,
  onClose,
  onSaved,
  onDeactivate,
}: {
  title: string;
  options: PlanOptions;
  plan?: PlanRow;
  detail?: PlanDetail;
  onClose: () => void;
  onSaved: (saved: PlanRow) => void;
  onDeactivate?: (plan: PlanRow) => void;
}) {
  const { t } = useTranslation();
  const [unitId, setUnitId] = useState(plan?.unit.id ?? (options.units.length === 1 ? options.units[0].id : ""));
  const unit = options.units.find((u) => u.id === unitId);
  const [modalityId, setModalityId] = useState(plan?.modality.id ?? "");
  const [ageRangeId, setAgeRangeId] = useState(plan?.ageRange?.id ?? "");
  const [cents, setCents] = useState<number | null>(plan?.valueCents ?? null);
  const [chosenFrequency, setFrequency] = useState(plan ? (plan.weeklyFrequency?.toString() ?? "") : "");
  const [other, setOther] = useState(plan?.validOtherUnits ?? false);
  const [unpaid, setUnpaid] = useState<"KEEP" | "ADJUST">("KEEP");
  const [paidDifference, setPaidDifference] = useState(false);
  const [serverErrors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  // RN-PLA-02: de 1x até os dias com turma da modalidade na unidade, mais a frequência atual do plano (que vale até ser editada) e Livre.
  const classDays = (plan ? options.units.find((u) => u.id === plan.unit.id)?.modalities.find((m) => m.id === plan.modality.id)?.classDays : unit?.modalities.find((m) => m.id === modalityId)?.classDays) ?? 0;
  const frequencies = [1, 2, 3, 4, 5, 6].filter((n) => n <= classDays || n === plan?.weeklyFrequency);
  // Ao trocar unidade ou modalidade, a escolha que sumiu da lista volta para Livre.
  const frequency = chosenFrequency && frequencies.includes(Number(chosenFrequency)) ? chosenFrequency : "";

  const validCents = cents !== null && cents >= 1 && cents <= 99_999_999;
  const valueChanged = !!plan && validCents && cents !== plan.valueCents;
  // R12: o aviso existe desde a abertura (valor atual) e só o número muda enquanto se digita.
  const impact = usePlanImpact(plan?.id, plan ? (validCents ? cents : plan.valueCents) : null);

  // Erro de campo só depois de tentar salvar, e some quando o valor fica válido (RNF-50); o do servidor vale até o próximo envio.
  const form = useFormErrors(validate);
  const errors: Errors = { ...serverErrors, ...form.visible };

  function validate(): Errors {
    const found: Errors = {};
    if (!plan && !unitId) found.unit = t("plans.form.unitRequired");
    if (!plan && !modalityId) found.modality = t("plans.form.modalityRequired");
    if (!validCents) found.value = t("plans.form.valueInvalid");
    return found;
  }

  async function submit() {
    setErrors({});
    const invalid = form.touchAll();
    if (invalid || cents === null) return;
    const input: PlanInput = {
      ageRangeId: ageRangeId || null,
      valueCents: cents,
      weeklyFrequency: frequency ? (Number(frequency) as PlanFrequency) : null,
      validOtherUnits: options.crossUnitTraining === "plan" && other,
      ...(plan ? (valueChanged ? { unpaidCharges: unpaid, paidFutureDifference: paidDifference } : {}) : { unitId, modalityId }),
    };
    setBusy(true);
    try {
      const saved = plan ? await updatePlan(plan.id, input) : await createPlan(input);
      onClose();
      onSaved(saved);
    } catch (e) {
      const next: Errors = {};
      if (e instanceof ApiError && e.fields.length) for (const f of e.fields) next[FIELD[f.field] ?? "form"] = f.message;
      else if (e instanceof ApiError && e.status === 409) next.form = t("plans.form.conflict");
      else setFailure(e);
      setErrors(next);
    } finally {
      setBusy(false);
    }
  }

  const k = "plans.form.";
  const frequencySelect = (
    <Field label={t(`${k}frequency`)} error={errors.frequency}>
      {(c) => (
        <Select {...c} value={frequency} onChange={(e) => setFrequency(e.target.value)}>
          {frequencies.map((n) => (
            <option key={n} value={n}>
              {t(`${k}frequencyOption`, { count: n })}
            </option>
          ))}
          <option value="">{t(`${k}frequencyOptions.free`)}</option>
        </Select>
      )}
    </Field>
  );
  const ageRangeSelect = (
    <Field label={t(`${k}ageRange`)} error={errors.ageRange}>
      {(c) => (
        <Select {...c} value={ageRangeId} onChange={(e) => setAgeRangeId(e.target.value)}>
          <option value="">{t(`${k}ageRangeNone`)}</option>
          {options.ageRanges.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
  // Prévia do nome (RN-PLA-07), no mesmo formato do servidor; na edição, o nome atual até mudar frequência ou faixa.
  const modalityName = plan?.modality.name ?? unit?.modalities.find((m) => m.id === modalityId)?.name;
  const unchanged = !!plan && frequency === (plan.weeklyFrequency?.toString() ?? "") && ageRangeId === (plan.ageRange?.id ?? "");
  const ageRangeName = options.ageRanges.find((a) => a.id === ageRangeId)?.name;
  const base = modalityName && t("plans.name.base", { modality: modalityName, frequency: frequency ? t("plans.table.perWeek", { count: Number(frequency) }) : t("plans.table.free") });
  const generated = unchanged ? plan.name : base && (ageRangeName ? t("plans.name.withAge", { base, ageRange: ageRangeName }) : base);
  const nameView = (
    <div className="flex flex-col gap-1">
      <span id="plan-generated-name" className="text-sm font-medium">
        {t(`${k}generatedName`)}
      </span>
      <output aria-labelledby="plan-generated-name" className={generated ? "text-base font-semibold" : "text-sm text-muted-foreground"}>
        {generated || t(`${k}namePending`)}
      </output>
    </div>
  );
  const impactData = impact.impact;

  return (
    <Modal
      open
      size="lg"
      onOpenChange={(o) => !o && !busy && onClose()}
      title={title}
      footer={
        <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-2">
          {plan && onDeactivate && (
            <Button writes type="button" variant="danger" className="min-h-11" disabled={busy} onClick={() => onDeactivate(plan)} aria-label={t(`${k}deactivateLabel`)}>
              {t(`${k}deactivate`)}
            </Button>
          )}
          {plan && <LastChange value={detail?.lastChange ?? null} />}
          <div className="ml-auto flex flex-wrap gap-2">
            <Button type="button" variant="outline" className="min-h-11" onClick={onClose} disabled={busy}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" form={FORM_ID} className="min-h-11" loading={busy} aria-label={t(plan ? `${k}saveLabel` : `${k}createLabel`)}>
              {t(plan ? `${k}save` : `${k}create`)}
            </Button>
          </div>
        </div>
      }
    >
      <form
        id={FORM_ID}
        noValidate
        className="flex flex-col gap-4"
        aria-busy={busy}
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) void submit();
        }}
      >
        {plan ? (
          <>
            <p className="text-sm text-muted-foreground">
              {t(`${k}unit`)}: {plan.unit.name}
            </p>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={t(`${k}modality`)}>{(c) => <Input {...c} disabled readOnly value={plan.modality.name} />}</Field>
              {frequencySelect}
              {ageRangeSelect}
            </div>
            {nameView}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t(`${k}valueCurrent`)}>{(c) => <Input {...c} disabled value={formatMoney(plan.valueCents)} readOnly />}</Field>
              <div className="flex flex-col gap-1">
                <MoneyField label={t(`${k}valueNew`)} required initial={plan.valueCents} max={LIMITS.planCents} onChange={setCents} />
                {errors.value && <p className="text-xs text-danger-foreground">{errors.value}</p>}
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t(`${k}unit`)} required error={errors.unit}>
                {(c) => (
                  <Select
                    {...c}
                    value={unitId}
                    onChange={(e) => {
                      setUnitId(e.target.value);
                      setModalityId("");
                    }}
                  >
                    <option value="">{t(`${k}choose`)}</option>
                    {options.units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label={t(`${k}modality`)} required error={errors.modality} hint={unit && unit.modalities.length === 0 ? t(`${k}noModalities`) : undefined}>
                {(c) => (
                  <Select {...c} disabled={!unitId} value={modalityId} onChange={(e) => setModalityId(e.target.value)}>
                    <option value="">{t(`${k}choose`)}</option>
                    {(unit?.modalities ?? []).map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {frequencySelect}
              {ageRangeSelect}
            </div>
            {nameView}
            <div className="flex flex-col gap-1">
              <MoneyField label={t(`${k}valueNewCreate`)} required max={LIMITS.planCents} onChange={setCents} />
              {errors.value && <p className="text-xs text-danger-foreground">{errors.value}</p>}
            </div>
          </>
        )}
        {options.crossUnitTraining === "plan" ? (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <span className="text-sm font-medium">{t(`${k}validOtherUnits`)}</span>
            <SegmentedChoice
              label={t(`${k}validOtherUnits`)}
              value={String(other)}
              onChange={(v) => setOther(v === "true")}
              options={[
                { value: "true", label: t(`${k}yes`) },
                { value: "false", label: t(`${k}no`) },
              ]}
            />
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{t(`${k}crossUnit.${options.crossUnitTraining}`)}</p>
        )}
        {plan && (
          <section className="flex flex-col gap-3">
            {impact.status === "loading" && !impactData && <p role="status">{t(`${k}impact.loading`)}</p>}
            {impact.status === "error" && !impactData && <Banner tone="danger">{t(`${k}impact.error`)}</Banner>}
            {impactData && <Banner tone="warn">{t(`${k}impact.students`, { count: impactData.studentsAffected })}</Banner>}
            {valueChanged && (impactData?.unpaidCharges ?? 0) > 0 && (
              <ChoiceCards
                legend={t(`${k}impact.unpaid`, { count: impactData?.unpaidCharges })}
                value={unpaid}
                onChange={(v) => setUnpaid(v as "KEEP" | "ADJUST")}
                options={[
                  { value: "KEEP", label: t(`${k}impact.unpaidKeep`) },
                  { value: "ADJUST", label: t(`${k}impact.unpaidAdjust`) },
                ]}
              />
            )}
            {valueChanged && (impactData?.paidFutureCharges ?? 0) > 0 && (
              <ChoiceCards
                legend={t(`${k}impact.paid`, { count: impactData?.paidFutureCharges })}
                value={String(paidDifference)}
                onChange={(v) => setPaidDifference(v === "true")}
                options={[
                  { value: "false", label: t(`${k}impact.paidNone`) },
                  { value: "true", label: t(`${k}impact.paidCharge`), aside: t(`${k}impact.paidAside`) },
                ]}
              />
            )}
            {impactData && <p className="text-xs text-muted-foreground">{t(`${k}impact.note`)}</p>}
          </section>
        )}
        {failure != null && <ActionError error={failure} />}
        {errors.form && <Banner tone="danger">{errors.form}</Banner>}
      </form>
    </Modal>
  );
}
