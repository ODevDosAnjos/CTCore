import { useTranslation } from "react-i18next";
import { Card } from "@/components/Card";
import { NumberField } from "@/components/fields/fields";
import { RadioCard } from "@/components/ui/radio-card";
import { SwitchRow } from "@/features/units/SwitchRow";
import { RANGES, type NumericRule, type RulesDraft } from "./rulesDraft";
import type { CrossUnitTraining } from "./useOrganization";

const CROSS: CrossUnitTraining[] = ["allowed", "denied", "plan"];
type Errors = Partial<Record<NumericRule | "crossUnitTraining", string>>;

function NumberRule({
  rule,
  unit,
  hint,
  draft,
  set,
  canEdit,
  error,
}: {
  rule: NumericRule;
  unit: "days" | "months";
  hint?: boolean;
  draft: RulesDraft;
  set: (key: NumericRule, value: string) => void;
  canEdit: boolean;
  error?: string;
}) {
  const { t } = useTranslation();
  return (
    <NumberField
      label={t(`organization.rules.${rule}`)}
      hint={hint && !error ? t(`organization.rules.${rule}Hint`) : undefined}
      error={error}
      min={RANGES[rule][0]}
      max={RANGES[rule][1]}
      suffix={t(`organization.rules.${unit}`)}
      autoComplete="off"
      disabled={!canEdit}
      value={draft[rule] === "" ? null : Number(draft[rule])}
      onChange={(v) => set(rule, v === null ? "" : String(v))}
    />
  );
}

// RF-ORG-01 / RN-ORG-13: regras agrupadas por assunto, cada grupo num cartão. Os valores são do formulário da tela; aqui só se mostra e se digita.
export function RulesCard({ draft, onChange, canEdit, errors }: { draft: RulesDraft; onChange: (next: RulesDraft) => void; canEdit: boolean; errors: Errors }) {
  const { t } = useTranslation();
  const set = <K extends keyof RulesDraft>(key: K, value: RulesDraft[K]) => onChange({ ...draft, [key]: value });
  const shared = { draft, set, canEdit };
  return (
    <div className="flex flex-col gap-4">
      <Card heading="h2" title={t("organization.rules.groups.billing")}>
        <div className="grid gap-3 sm:grid-cols-2">
          <NumberRule rule="deactivationDays" unit="days" hint error={errors.deactivationDays} {...shared} />
        </div>
      </Card>
      <Card heading="h2" title={t("organization.rules.groups.students")}>
        <div className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <NumberRule rule="formerStudentRetentionMonths" unit="months" error={errors.formerStudentRetentionMonths} {...shared} />
          </div>
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-sm font-medium">{t("organization.rules.crossUnitTraining")}</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {CROSS.map((value) => (
                <RadioCard
                  key={value}
                  name="cross-unit-training"
                  label={t(`organization.rules.crossUnit.${value}`)}
                  checked={draft.crossUnitTraining === value}
                  disabled={!canEdit}
                  onChange={() => set("crossUnitTraining", value)}
                />
              ))}
            </div>
            {errors.crossUnitTraining && (
              <p role="alert" className="text-xs text-danger-foreground">
                {errors.crossUnitTraining}
              </p>
            )}
          </fieldset>
          <SwitchRow
            label={t("organization.rules.notifyGraduation")}
            description={t("organization.rules.notifyGraduationHint")}
            checked={draft.notifyGraduation}
            disabled={!canEdit}
            onChange={(v) => set("notifyGraduation", v)}
          />
        </div>
      </Card>
      <Card heading="h2" title={t("organization.rules.groups.trial")}>
        <div className="grid gap-3 sm:grid-cols-2">
          <NumberRule rule="trialRetentionMonths" unit="months" hint error={errors.trialRetentionMonths} {...shared} />
        </div>
      </Card>
    </div>
  );
}
