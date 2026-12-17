import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CHAR_COUNTER_FIELD, CharCounter } from "@/components/CharCounter";
import { Field, Select } from "@/components/ui/field";
import { OTHER, REASON_CODES, REASON_TEXT_MAX, REASON_TEXT_MIN, type ReasonContext, type ReasonValue } from "@/features/reasons/reasons";

/**
 * RNF-47: motivo em lista do contexto, com "Outro" por último. Só o "Outro" abre o texto (3 a 200 caracteres, com contador), logo abaixo da lista;
 * trocar para um motivo da lista descarta o texto. O erro do texto só aparece depois de sair do campo (RNF-50); `error` e `textError` são os do servidor.
 */
export function ReasonSelect({
  context,
  value,
  onChange,
  label,
  note,
  error,
  textError,
  optional,
}: {
  context: ReasonContext;
  value: ReasonValue;
  onChange: (v: ReasonValue) => void;
  label: string;
  note?: ReactNode;
  error?: string;
  textError?: string;
  optional?: boolean;
}) {
  const { t } = useTranslation();
  const textId = useId();
  const [left, setLeft] = useState(false);
  const length = value.text.trim().length;
  const own = left && (length < REASON_TEXT_MIN || length > REASON_TEXT_MAX) ? t("reasons.textError") : undefined;
  const shownTextError = textError ?? own;

  return (
    <div className="flex flex-col gap-3">
      <Field label={label} required={!optional} hint={typeof note === "string" ? note : undefined} error={error}>
        {(c) => (
          <Select
            {...c}
            value={value.code}
            onChange={(e) => {
              setLeft(false);
              onChange({ code: e.target.value, text: e.target.value === OTHER ? value.text : "" });
            }}
          >
            <option value="">{t("reasons.choose")}</option>
            {REASON_CODES[context].map((code) => (
              <option key={code} value={code}>
                {t(`reasons.${code}`)}
              </option>
            ))}
            <option value={OTHER}>{t("reasons.OTHER")}</option>
          </Select>
        )}
      </Field>
      {typeof note !== "string" && note}
      {value.code === OTHER && (
        <div className="flex flex-col gap-1">
          <label htmlFor={textId} className="text-sm font-medium">
            {t("reasons.textLabel")}
            <span aria-hidden> *</span>
          </label>
          <CharCounter
            id={textId}
            value={value.text}
            max={REASON_TEXT_MAX}
            onChange={(text) => onChange({ code: value.code, text })}
            onBlur={() => setLeft(true)}
            rows={3}
            aria-required="true"
            aria-invalid={shownTextError ? true : undefined}
            aria-describedby={shownTextError ? `${textId}-erro` : undefined}
            className={CHAR_COUNTER_FIELD}
          />
          {shownTextError && (
            <p id={`${textId}-erro`} className="text-sm text-danger-foreground">
              {shownTextError}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
