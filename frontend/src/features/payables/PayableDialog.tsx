import { useState } from "react";
import { useTranslation } from "react-i18next";
import { MoneyField } from "@/components/fields/fields";
import { CharCounter, CHAR_COUNTER_FIELD } from "@/components/CharCounter";
import { DateField } from "@/components/ui/date-field";
import { Field, Input, Select } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { ModalityDialog } from "@/features/students/ModalityPickers";
import { ApiError } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";
import { MAX_PAYABLE_CENTS, PAYABLE_CATEGORIES, PAYABLE_KINDS, type Payable, type PayableInput, type PayableKind } from "./types";
import { createPayable, updatePayable } from "./usePayables";

const invalid = (fields: Record<string, string>) => new ApiError(422, "UNPROCESSABLE", Object.entries(fields).map(([field, message]) => ({ field, message })));

// RF-CPG-02 (RN-CPG-01, RN-CPG-03): lança ou edita uma conta a pagar na mesma janela. Na edição o tipo e a unidade não mudam e o valor da variável sem valor só vem por "Confirmar valor" (D7).
// A conferência dos campos é a do servidor (422 no campo); aqui o navegador só poupa o envio do que é óbvio.
export function PayableDialog({ unitId, payable, onClose, onDone }: { unitId: string; payable?: Payable; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const k = "payables.form.";
  const [description, setDescription] = useState(payable?.description ?? "");
  const [category, setCategory] = useState<string>(payable?.category ?? "");
  const [categoryText, setCategoryText] = useState(payable?.categoryText ?? "");
  const [teacherId, setTeacherId] = useState(payable?.teacherId ?? "");
  const [kind, setKind] = useState<PayableKind | "">(payable?.kind ?? "");
  const [amount, setAmount] = useState<number | null>(payable?.amountCents ?? null);
  const [dueOn, setDueOn] = useState(payable?.dueOn ?? "");
  const [observation, setObservation] = useState(payable?.observation ?? "");
  const teachers = useApiQuery<{ items: { id: string; name: string }[] }>(category === "TEACHER_PAY" ? `/teachers?unitId=${payable?.unitId ?? unitId}&status=ACTIVE&size=100` : null);
  // Variável sem valor: o campo some (na edição) ou fica opcional (no lançamento).
  const noAmount = payable ? payable.amountCents === null : false;
  const amountOptional = kind === "VARIABLE";

  function body(): PayableInput {
    const errors: Record<string, string> = {};
    if (description.trim().length < 3) errors.description = t(`${k}errors.description`);
    if (!category) errors.category = t(`${k}errors.category`);
    if (category === "OTHER" && categoryText.trim().length < 3) errors.categoryText = t(`${k}errors.categoryText`);
    if (category === "TEACHER_PAY" && !teacherId) errors.teacherId = t(`${k}errors.teacherId`);
    if (!kind) errors.kind = t(`${k}errors.kind`);
    if (!noAmount && !(amountOptional && amount === null) && (amount === null || amount < 1)) errors.amountCents = t(`${k}errors.amountCents`);
    if (!dueOn) errors.dueOn = t(`${k}errors.dueOn`);
    if (Object.keys(errors).length) throw invalid(errors);
    return {
      ...(payable ? {} : { unitId }),
      kind: kind as PayableKind,
      description: description.trim(),
      category: category as PayableInput["category"],
      ...(category === "OTHER" ? { categoryText: categoryText.trim() } : {}),
      ...(category === "TEACHER_PAY" ? { teacherId } : {}),
      amountCents: noAmount ? null : amount,
      dueOn,
      ...(observation.trim() ? { observation: observation.trim() } : {}),
    };
  }

  return (
    <ModalityDialog
      title={payable ? t(`${k}editTitle`) : t(`${k}title`)}
      state="ready"
      size="md"
      scrim="canvas"
      cancelLabel={t("common.cancel")}
      submitLabel={payable ? t(`${k}save`) : t(`${k}submit`)}
      submitAriaLabel={payable ? t(`${k}saveLabel`) : t(`${k}submitLabel`)}
      canSubmit
      errorPrefix={`${k}failure.`}
      work={() => {
        const input = body();
        return payable ? updatePayable(payable.id, input) : createPayable(input);
      }}
      onClose={onClose}
      onDone={() => {
        toast.success(t(payable ? "payables.updated" : "payables.created"));
        onDone();
      }}
    >
      {(errors) => (
        <>
          <Field label={t(`${k}description`)} required hint={t(`${k}descriptionCount`, { count: description.length, max: 120 })} error={errors.description}>
            {(c) => <Input {...c} value={description} maxLength={120} onChange={(e) => setDescription(e.target.value)} />}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t(`${k}category`)} required error={errors.category}>
              {(c) => (
                <Select {...c} value={category} onChange={(e) => setCategory(e.target.value)}>
                  <option value="">{t(`${k}choose`)}</option>
                  {PAYABLE_CATEGORIES.map((id) => (
                    <option key={id} value={id}>
                      {t(`payables.categories.${id}`)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label={t(`${k}kind`)} required hint={payable ? t(`${k}kindFixed`) : undefined} error={errors.kind}>
              {(c) => (
                <Select {...c} value={kind} disabled={!!payable} onChange={(e) => setKind(e.target.value as PayableKind)}>
                  <option value="">{t(`${k}choose`)}</option>
                  {PAYABLE_KINDS.map((id) => (
                    <option key={id} value={id}>
                      {t(`payables.kinds.${id}`)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
          {category === "OTHER" && (
            <Field label={t(`${k}categoryText`)} required error={errors.categoryText}>
              {(c) => <Input {...c} value={categoryText} maxLength={60} onChange={(e) => setCategoryText(e.target.value)} />}
            </Field>
          )}
          {category === "TEACHER_PAY" && (
            <Field label={t(`${k}teacher`)} required error={errors.teacherId ?? (teachers.status === "error" ? t(`${k}teachersError`) : undefined)}>
              {(c) => (
                <Select {...c} value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
                  <option value="">{t(`${k}choose`)}</option>
                  {(teachers.data?.items ?? []).map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                  {payable?.teacherId && !teachers.data?.items.some((x) => x.id === payable.teacherId) && <option value={payable.teacherId}>{payable.teacherName}</option>}
                </Select>
              )}
            </Field>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            {!noAmount && (
              <MoneyField
                label={t(`${k}amount`)}
                required={!amountOptional}
                hint={amountOptional ? t(`${k}amountOptional`) : undefined}
                max={MAX_PAYABLE_CENTS}
                initial={payable?.amountCents ?? null}
                placeholder={t(`${k}amountPlaceholder`)}
                error={errors.amountCents}
                onChange={setAmount}
              />
            )}
            <Field label={t(`${k}dueOn`)} required error={errors.dueOn}>
              {(c) => <DateField {...c} iconLeft value={dueOn} onChange={(e) => setDueOn(e.target.value)} />}
            </Field>
          </div>
          <Field label={t(`${k}observation`)} error={errors.observation}>
            {(c) => <CharCounter {...c} value={observation} max={500} rows={3} onChange={setObservation} className={CHAR_COUNTER_FIELD} />}
          </Field>
        </>
      )}
    </ModalityDialog>
  );
}
