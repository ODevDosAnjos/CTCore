import { useTranslation } from "react-i18next";
import { MoneyField } from "@/components/fields/fields";
import { DateField } from "@/components/ui/date-field";
import { Field, Input } from "@/components/ui/field";
import { LIMITS } from "@/lib/limits";
import { todayIso } from "@/lib/format";

const k = "charges.creation.";

/** Descrição, valor e vencimento da cobrança avulsa (RN-COB-11), de um aluno ou em grupo. */
export function OneOffFields({ description, onDescription, onAmount, dueOn, onDueOn, errors }: {
  description: string;
  onDescription: (v: string) => void;
  onAmount: (v: number | null) => void;
  dueOn: string;
  onDueOn: (v: string) => void;
  errors: Record<string, string>;
}) {
  const { t } = useTranslation();
  return (
    <>
      <Field label={t(`${k}description`)} required hint={t(`${k}descriptionCount`, { count: description.length, max: 80 })} error={errors.description}>
        {(c) => <Input {...c} value={description} maxLength={80} onChange={(e) => onDescription(e.target.value)} />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <MoneyField label={t(`${k}amount`)} required max={LIMITS.chargeCents} placeholder={t(`${k}amountPlaceholder`)} onChange={onAmount} />
          {errors.amountCents && <p className="text-xs text-danger-foreground">{errors.amountCents}</p>}
        </div>
        <Field label={t(`${k}dueOn`)} required error={errors.dueOn}>
          {(c) => <DateField {...c} iconLeft min={todayIso()} value={dueOn} onChange={(e) => onDueOn(e.target.value)} />}
        </Field>
      </div>
    </>
  );
}
