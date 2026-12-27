import { useState, type InputHTMLAttributes, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Field, Input } from "@/components/ui/field";
import { LIMITS } from "@/lib/limits";
import { clampDigits, formatCpf, formatDate, formatMoney, formatPhone, isValidCpf, isValidPhone, onlyDigits, parseDate, parseMoney, parsePastedMoney } from "./masks";

type BaseProps = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "defaultValue" | "onChange" | "type" | "min" | "max"> & {
  label: string;
  /** Texto de erro próprio; o padrão vem de pt-BR.json. */
  errorText?: string;
};

type Props<T> = BaseProps & { initial?: T; onChange: (value: T) => void; /** Indicador no fim do campo (ex.: "conferindo" do CPF). */ end?: ReactNode; /** Erro que vem de fora (servidor ou envio do formulário); vence o do próprio campo. */ error?: string };

type MaskedProps<T> = Props<T> & {
  format: (typed: string) => string;
  toValue: (display: string) => T;
  isValid: (display: string) => boolean;
  errorKey: string;
  inputMode: "numeric" | "tel";
  toDisplay: (v: T) => string;
  /** Texto colado que tem leitura própria; devolve o texto a exibir ou null para seguir a máscara normal. */
  fromPaste?: (pasted: string) => string | null;
};

// O texto exibido fica no campo; quem usa recebe só o valor limpo. Erro aparece ao sair do campo.
function MaskedField<T>({ label, errorText, initial, onChange, format, toValue, isValid, errorKey, inputMode, toDisplay, fromPaste, className, end, error, ...rest }: MaskedProps<T>) {
  const { t } = useTranslation();
  const [display, setDisplay] = useState(() => (initial === undefined ? "" : toDisplay(initial)));
  const [touched, setTouched] = useState(false);
  const invalid = touched && display !== "" && !isValid(display);
  return (
    <Field label={label} required={rest.required} error={error ?? (invalid ? (errorText ?? t(errorKey)) : undefined)}>
      {(control) => (
        <Input
          {...rest}
          {...control}
          type="text"
          inputMode={inputMode}
          className={className}
          suffix={end}
          value={display}
          onChange={(e) => {
            const next = format(e.target.value);
            setDisplay(next);
            onChange(toValue(next));
          }}
          onPaste={(e) => {
            rest.onPaste?.(e);
            const next = fromPaste?.(e.clipboardData.getData("text/plain"));
            if (next == null) return;
            // Colar substitui o valor do campo.
            e.preventDefault();
            setDisplay(next);
            onChange(toValue(next));
          }}
          onBlur={(e) => {
            setTouched(true);
            rest.onBlur?.(e);
          }}
        />
      )}
    </Field>
  );
}

/** Entrega só dígitos (11). */
export function CpfField(p: Props<string>) {
  return (
    <MaskedField
      {...p}
      format={formatCpf}
      toValue={onlyDigits}
      isValid={isValidCpf}
      errorKey="fields.cpfInvalid"
      inputMode="numeric"
      toDisplay={formatCpf}
      placeholder={p.placeholder ?? "000.000.000-00"}
    />
  );
}

/** Entrega só dígitos (DDD + número); colado com +55, o código do país sai. */
export function PhoneField(p: Props<string>) {
  const { t } = useTranslation();
  return (
    <MaskedField
      {...p}
      format={formatPhone}
      toValue={onlyDigits}
      isValid={isValidPhone}
      errorKey="fields.phoneInvalid"
      inputMode="tel"
      toDisplay={formatPhone}
      placeholder={p.placeholder ?? t("fields.phonePlaceholder")}
    />
  );
}

type ValueProps = BaseProps & {
  initial?: number | null;
  /** Valor controlado por quem usa (rascunho de formulário que pode ser trocado de fora); sem ele o campo guarda o próprio valor. */
  value?: number | null;
  /** Erro que vem de fora (servidor ou envio do formulário); vale mesmo antes de sair do campo. */
  error?: string;
  hint?: string;
  onChange: (value: number | null) => void;
};

type ValueFieldProps = ValueProps & {
  toDisplay: (v: number | null) => string;
  fromText: (text: string) => number | null;
  /** Texto colado que tem leitura própria: centavos (ou o que a máscara entende) ou null para seguir a digitação. */
  fromPaste?: (pasted: string) => number | null;
  /** Mensagem de erro do valor (já traduzida) ou undefined. `overflow`: o que foi colado passava do limite. */
  check: (v: number | null, overflow: boolean) => string | undefined;
  /** Passa do limite colado? Se sim, o valor anterior fica e o erro aparece ao sair do campo. */
  exceeds?: (v: number) => boolean;
  suffix?: string;
};

// Campo de valor ou número: o valor limpo fica aqui dentro e sai por `onChange`; erro só depois de sair do campo.
function ValueField({ label, errorText, initial, value: controlled, error, hint, onChange, toDisplay, fromText, fromPaste, check, exceeds, suffix, ...rest }: ValueFieldProps) {
  const [own, setValue] = useState<number | null>(initial ?? null);
  const value = controlled === undefined ? own : controlled;
  const [touched, setTouched] = useState(false);
  const [overflow, setOverflow] = useState(false);
  const set = (v: number | null) => {
    setValue(v);
    setOverflow(false);
    onChange(v);
  };
  const message = touched ? check(value, overflow) : undefined;
  return (
    <Field id={rest.id} label={label} required={rest.required} hint={hint} error={error ?? (message ? (errorText ?? message) : undefined)}>
      {(control) => (
        <Input
          {...rest}
          {...control}
          type="text"
          inputMode="numeric"
          suffix={suffix}
          value={toDisplay(value)}
          onChange={(e) => set(fromText(e.target.value))}
          onPaste={(e) => {
            rest.onPaste?.(e);
            const pasted = fromPaste?.(e.clipboardData.getData("text/plain")) ?? null;
            if (pasted === null) return;
            e.preventDefault();
            if (exceeds?.(pasted)) setOverflow(true);
            else set(pasted);
          }}
          onBlur={(e) => {
            setTouched(true);
            rest.onBlur?.(e);
          }}
        />
      )}
    </Field>
  );
}

/** Entrega centavos inteiros, ou null se vazio. Digitado, cada dígito entra como centavo; colado, o texto é lido em reais. `max` e `min` (centavos) vêm do contexto: o que passaria de `max` não entra. */
export function MoneyField({ max, min, ...p }: ValueProps & { max?: number; min?: number }) {
  const { t } = useTranslation();
  return (
    <ValueField
      {...p}
      placeholder={p.placeholder ?? formatMoney(0)}
      toDisplay={formatMoney}
      fromText={(s) => parseMoney(s, max)}
      fromPaste={parsePastedMoney}
      exceeds={(cents) => max !== undefined && cents > max}
      check={(v, overflow) => {
        if (overflow || (v !== null && max !== undefined && v > max)) return t("fields.moneyMax", { value: formatMoney(max ?? 0) });
        if (v !== null && min !== undefined && v < min) return t("fields.moneyMin", { value: formatMoney(min) });
        return undefined;
      }}
    />
  );
}

/** Inteiro de 1 a 100 com "%" no campo; null enquanto vazio (e vazio acusa erro depois de sair). */
export function PercentField(p: ValueProps) {
  const { t } = useTranslation();
  const { min, max } = LIMITS.percent;
  return (
    <ValueField
      {...p}
      suffix="%"
      toDisplay={(v) => (v === null ? "" : String(v))}
      fromText={(s) => digitsToNumber(clampDigits(s, max))}
      check={(v) => (v === null || v < min || v > max ? t("fields.percentRange") : undefined)}
    />
  );
}

/** Inteiro de `min` a `max` do contexto, só dígitos; `suffix` é a unidade ("dias", "alunos"). */
export function NumberField({ min, max, suffix, ...p }: ValueProps & { min: number; max: number; suffix?: string }) {
  const { t } = useTranslation();
  return (
    <ValueField
      {...p}
      suffix={suffix}
      toDisplay={(v) => (v === null ? "" : String(v))}
      fromText={(s) => digitsToNumber(clampDigits(s, max))}
      check={(v) => {
        if (v === null) return p.required ? t("fields.required") : undefined;
        return v < min || v > max ? t("fields.numberRange", { min, max }) : undefined;
      }}
    />
  );
}

const digitsToNumber = (d: string) => (d ? Number(d) : null);

/** Entrega aaaa-mm-dd quando a data existe; "" enquanto incompleta ou inexistente. */
export function DateField(p: Props<string>) {
  const { t } = useTranslation();
  return (
    <MaskedField
      {...p}
      format={formatDate}
      toValue={(s) => parseDate(s) ?? ""}
      isValid={(s) => parseDate(s) !== null}
      errorKey="fields.dateInvalid"
      inputMode="numeric"
      toDisplay={(iso) => (iso ? iso.split("-").reverse().join("/") : "")}
      placeholder={p.placeholder ?? t("fields.datePlaceholder")}
    />
  );
}
