import { useState } from "react";
import { useTranslation } from "react-i18next";
import { MoneyField, PercentField } from "@/components/fields/fields";
import { formatMoney } from "@/components/fields/masks";
import { ReasonSelect } from "@/components/ReasonSelect";
import { ErrorState, ForbiddenState } from "@/components/states";
import { Checkbox } from "@/components/ui/checkbox";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { SummaryBox } from "@/components/ui/summary-box";
import { addDays } from "@/features/agenda/agendaDates";
import { EMPTY_REASON, reasonBody, reasonValid, type ReasonValue } from "@/features/reasons/reasons";
import { todayIso } from "@/lib/format";
import { dayMonth } from "./benefitFormat";
import type { BenefitRow } from "./useBenefits";
import type { BenefitType, UpdateBody, useBenefitPreview } from "./useGrantBenefit";

/** Tipo, valor, "Integral", validade e motivo de um benefício, como a janela guarda (conceder e editar). */
export interface BenefitDraft {
  type: BenefitType;
  percent: number | null;
  amount: number | null;
  integral: boolean;
  validUntil: string;
  reason: ReasonValue;
}

export const EMPTY_DRAFT: BenefitDraft = { type: "PERCENT", percent: null, amount: null, integral: false, validUntil: "", reason: EMPTY_REASON };

/** O benefício atual como rascunho da edição; texto antigo sem código vira "Outro" com o texto. */
export function draftOf(b: BenefitRow): BenefitDraft {
  return {
    type: b.type,
    percent: b.type === "PERCENT" ? b.value : null,
    amount: b.type === "AMOUNT" ? b.value : null,
    integral: b.type === "PERCENT" && b.value === 100,
    validUntil: b.validUntil ?? "",
    reason: { code: b.reason ?? (b.reasonText ? "OTHER" : ""), text: b.reasonText ?? "" },
  };
}

/** RN-BEN-02 (D2): "Integral" é bolsa de 100% nos dois tipos. */
export const draftType = (d: BenefitDraft): BenefitType => (d.integral ? "PERCENT" : d.type);

/** Valor a enviar: percentual de 1 a 100 ou centavos até o plano; null enquanto incompleto. */
export function draftValue(d: BenefitDraft, planCents?: number): number | null {
  if (d.integral) return 100;
  if (d.type === "PERCENT") return d.percent !== null && d.percent >= 1 && d.percent <= 100 ? d.percent : null;
  return d.amount !== null && d.amount >= 1 && (planCents === undefined || d.amount <= planCents) ? d.amount : null;
}

export const draftReady = (d: BenefitDraft, planCents?: number) => draftValue(d, planCents) !== null && reasonValid(d.reason);

export function draftBody(d: BenefitDraft, planCents?: number): UpdateBody {
  return { type: draftType(d), value: draftValue(d, planCents)!, reason: d.reason.code, ...reasonBody(d.reason), validUntil: d.validUntil || null };
}

// RF-BEN-02 e RF-BEN-03: os campos comuns de conceder e editar. O desconto em reais vai até o valor do plano; "Integral" desabilita o valor.
export function BenefitTermsFields({ draft, onChange, planCents, errors }: { draft: BenefitDraft; onChange: (d: BenefitDraft) => void; planCents?: number; errors: Record<string, string> }) {
  const { t } = useTranslation();
  const k = "benefits.grant.";
  const set = (patch: Partial<BenefitDraft>) => onChange({ ...draft, ...patch });
  return (
    <>
      <ChoiceCards
        legend={t(`${k}type`)}
        columns={2}
        value={draft.type}
        onChange={(v) => set({ type: v as BenefitType })}
        options={[
          { value: "PERCENT", label: t(`${k}typePercent`) },
          { value: "AMOUNT", label: t(`${k}typeAmount`) },
        ]}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          {draft.type === "PERCENT" ? (
            <PercentField key="percent" label={t(`${k}percent`)} initial={draft.percent} value={draft.integral ? 100 : undefined} disabled={draft.integral} onChange={(v) => set({ percent: v })} error={errors.value} />
          ) : (
            <MoneyField key="amount" label={t(`${k}amount`)} initial={draft.amount ?? undefined} value={draft.integral ? (planCents ?? null) : undefined} disabled={draft.integral} max={planCents} onChange={(v) => set({ amount: v })} error={errors.value} />
          )}
          <Checkbox label={t(`${k}integral`)} checked={draft.integral} onChange={(e) => set({ integral: e.target.checked })} />
        </div>
        <Field label={t(`${k}validUntil`)} error={errors.validUntil}>
          {(c) => <DateField {...c} iconLeft min={todayIso()} value={draft.validUntil} onChange={(e) => set({ validUntil: e.target.value })} />}
        </Field>
        <ReasonSelect context="GRANT_BENEFIT" label={t(`${k}reason`)} value={draft.reason} onChange={(reason) => set({ reason })} error={errors.reason} textError={errors.reasonText} />
      </div>
    </>
  );
}

// Resumo do servidor (plano, benefício, nova mensalidade e a mensalidade em que passa a valer). O bloco é estável (R12): enquanto a prévia nova carrega, ficam as
// últimas linhas; sem dados para pedir a prévia, só a linha de apoio (nunca o número do tipo anterior).
export function BenefitSummary({ preview, draft }: { preview: ReturnType<typeof useBenefitPreview>; draft: BenefitDraft }) {
  const { t } = useTranslation();
  const k = "benefits.grant.";
  const [last, setLast] = useState<string[]>([]);
  let items = preview.status === "loading" ? last : [];
  if (preview.status === "ready") {
    const value = draftValue(draft, preview.data.plan.valueCents);
    const next = preview.data.nextDueOn;
    // A mensalidade nasce 10 dias antes do vencimento, com o benefício desse dia (RN-COB-03): validade anterior a ele nunca alcança a próxima.
    const never = draft.validUntil !== "" && draft.validUntil < addDays(next, -10);
    items = [
      t(`${k}summary.plan`, { plan: preview.data.plan.name, value: formatMoney(preview.data.plan.valueCents) }),
      draftType(draft) === "PERCENT" ? t(`${k}summary.percent`, { value }) : t(`${k}summary.amount`, { value: formatMoney(value) }),
      ...(never
        ? [t(`${k}summary.never`, { date: dayMonth(next) })]
        : [
            t(`${k}summary.monthly`, { value: formatMoney(preview.data.newMonthlyValueCents) }),
            t(`${k}summary.from`, { date: dayMonth(next) }),
            ...(preview.data.newMonthlyValueCents === 0 ? [t(`${k}summary.zero`)] : []),
          ]),
    ];
  }
  if (items.join("\n") !== last.join("\n")) setLast(items);
  if (preview.status === "forbidden") return <ForbiddenState />;
  if (preview.status === "error") return <ErrorState onRetry={preview.reload} />;
  return <SummaryBox label={t(`${k}summary.title`)} items={items} emptyText={t(`${k}summary.empty`)} />;
}
