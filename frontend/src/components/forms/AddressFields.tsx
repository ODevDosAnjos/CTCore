import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Field, Input, Select } from "@/components/ui/field";
import { formatCep } from "@/components/fields/masks";
import { STATES } from "@/components/fields/states";
import { usePostalCode } from "./usePostalCode";

export type AddressValue = { postalCode: string; street: string; number: string; complement: string; district: string; city: string; state: string };
export type AddressField = keyof AddressValue;
const FIELD = { postalCode: "postalCode", street: "street", number: "number", complement: "complement", district: "district", city: "city" } as const;
const NUMERIC = "numeric";
export type AddressLabels = Record<AddressField | "stateChoose", string>;

/**
 * CEP, rua, número, complemento, bairro, cidade e UF juntos (RN-MAT-25). Ao completar o CEP, rua, bairro, cidade e UF
 * são preenchidos (sem sobrescrever o que a pessoa digitou depois da consulta) e o foco vai para o número.
 * Se a consulta falhar, nada trava: só um aviso discreto e os campos seguem editáveis.
 */
export function AddressFields({ value, onChange, errors, labels, required = false }: { value: AddressValue; onChange: (next: AddressValue) => void; errors: Partial<Record<AddressField, string>>; labels: AddressLabels; required?: boolean }) {
  const { t } = useTranslation();
  const numberInput = useRef<HTMLInputElement>(null);
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  });
  const lookup = usePostalCode(value.postalCode, (a, edited) => {
    const next = { ...latest.current };
    for (const f of ["street", "district", "city", "state"] as const) if (!edited.has(f)) next[f] = a[f];
    onChange(next);
    numberInput.current?.focus();
  });
  const set = (field: AddressField, v: string) => {
    lookup.edit(field);
    onChange({ ...value, [field]: field === "postalCode" ? formatCep(v) : v });
  };
  const text = (field: Exclude<AddressField, "state">, extra?: { inputRef?: typeof numberInput; mode?: "numeric"; end?: string }) => (
    <Field label={labels[field]} error={errors[field]} required={required && field !== "complement"}>
      {(c) => (
        <Input
          {...c}
          ref={extra?.inputRef}
          value={value[field]}
          inputMode={extra?.mode}
          autoComplete="off"
          aria-busy={field === "postalCode" && lookup.status === "loading" ? true : undefined}
          onChange={(e) => set(field, e.target.value)}
        />
      )}
    </Field>
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div>
          {text(FIELD.postalCode, { mode: NUMERIC })}
          {lookup.status === "loading" && <p role="status" className="mt-1 text-xs text-muted-foreground">{t("address.searching")}</p>}
          {lookup.status === "miss" && <p role="status" className="mt-1 text-xs text-muted-foreground">{t("address.notFound")}</p>}
        </div>
        <div className="sm:col-span-2">{text(FIELD.street)}</div>
        {text(FIELD.number, { inputRef: numberInput })}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        {text(FIELD.complement)}
        {text(FIELD.district)}
        {text(FIELD.city)}
        <Field label={labels.state} error={errors.state} required={required}>
          {(c) => (
            <Select {...c} className="font-normal" value={value.state} onChange={(e) => set("state", e.target.value)}>
              <option value="">{labels.stateChoose}</option>
              {STATES.map((uf) => (
                <option key={uf} value={uf}>
                  {uf}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
    </div>
  );
}
