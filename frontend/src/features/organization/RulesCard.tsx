import { useTranslation } from "react-i18next";
import { Card } from "@/components/Card";
import { NumberField } from "@/components/fields/fields";
import { RadioCard } from "@/components/ui/radio-card";
import { SwitchRow } from "@/features/units/SwitchRow";
import { RANGES, type NumericRule, type RulesDraft } from "./rulesDraft";

const RETENTION_MONTHS = [3, 6, 12];
type Errors = Partial<Record<NumericRule, string>>;

function NumberRule({
  rule,
  hint,
  draft,
  set,
  canEdit,
  error,
}: {
  rule: NumericRule;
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
      suffix={t("organization.rules.months")}
      autoComplete="off"
      disabled={!canEdit}
      value={draft[rule] === "" ? null : Number(draft[rule])}
      onChange={(v) => set(rule, v === null ? "" : String(v))}
    />
  );
}

function Options({ legend, name, options, error }: { legend: string; name: string; error?: string; options: { label: string; checked: boolean; disabled: boolean; select: () => void }[] }) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">{legend}</legend>
      <div className="grid gap-2 sm:grid-cols-3">
        {options.map((o) => (
          <RadioCard key={o.label} name={name} label={o.label} checked={o.checked} disabled={o.disabled} onChange={o.select} />
        ))}
      </div>
      {error && (
        <p role="alert" className="text-xs text-danger-foreground">
          {error}
        </p>
      )}
    </fieldset>
  );
}

// RF-ORG-01 / RN-ORG-13: regras agrupadas por assunto, cada grupo num cartão. Os valores são do formulário da tela; aqui só se mostra e se digita.
export function RulesCard({ draft, savedRetention, onChange, canEdit, errors }: { draft: RulesDraft; savedRetention: number; onChange: (next: RulesDraft) => void; canEdit: boolean; errors: Errors }) {
  const { t } = useTranslation();
  const set = <K extends keyof RulesDraft>(key: K, value: RulesDraft[K]) => onChange({ ...draft, [key]: value });
  const shared = { draft, set, canEdit };
  // RN-ORG-16: o valor antigo (ex.: 24) aparece enquanto for o salvo.
  const retention = RETENTION_MONTHS.includes(savedRetention) ? RETENTION_MONTHS : [...RETENTION_MONTHS, savedRetention];
  return (
    <div className="flex flex-col gap-4">
      <Card heading="h2" title={t("organization.rules.groups.students")}>
        <div className="flex flex-col gap-4">
          <Options
            legend={t("organization.rules.formerStudentRetentionMonths")}
            name="former-student-retention"
            error={errors.formerStudentRetentionMonths}
            options={retention.map((months) => ({
              label: t("organization.rules.monthsOption", { count: months }),
              checked: draft.formerStudentRetentionMonths === String(months),
              disabled: !canEdit,
              select: () => set("formerStudentRetentionMonths", String(months)),
            }))}
          />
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
          <NumberRule rule="trialRetentionMonths" hint error={errors.trialRetentionMonths} {...shared} />
        </div>
      </Card>
    </div>
  );
}
