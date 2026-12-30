import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { DateField } from "@/components/ui/date-field";
import { Field, Textarea } from "@/components/ui/field";
import { PAYMENT_METHODS, type PaymentMethod } from "./usePayment";

const MAX_OBSERVATION = 200;
const k = "payments.dialog.";

/** Meio, data e observação do pagamento no balcão (RF-COB-04), de uma cobrança ou de várias. `beside` fica ao lado da data. */
export function PaymentFields({ method, onMethod, day, today, onDay, dayError, observation, onObservation, beside }: {
  method: PaymentMethod;
  onMethod: (m: PaymentMethod) => void;
  day: string;
  today: string;
  onDay: (day: string) => void;
  dayError?: string;
  observation: string;
  onObservation: (v: string) => void;
  beside?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <>
      <ChoiceCards legend={t(`${k}method`)} columns={2} value={method} onChange={(v) => onMethod(v as PaymentMethod)} options={PAYMENT_METHODS.map((m) => ({ value: m, label: t(`${k}methods.${m}`) }))} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="payment-day" label={t(`${k}day`)} error={dayError}>
          {(c) => <DateField {...c} iconLeft value={day} max={today} onChange={(e) => onDay(e.target.value)} />}
        </Field>
        {beside}
      </div>
      <Field id="payment-observation" label={t(`${k}observation`)}>
        {(c) => (
          <>
            <Textarea {...c} rows={2} value={observation} onChange={(e) => onObservation(e.target.value.slice(0, MAX_OBSERVATION))} aria-describedby="payment-observation-count" />
            <p id="payment-observation-count" className="text-xs text-muted-foreground">
              {t(`${k}observationCount`, { count: observation.length, max: MAX_OBSERVATION })}
            </p>
          </>
        )}
      </Field>
    </>
  );
}
