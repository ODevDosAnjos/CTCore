import { useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Field, Input } from "@/components/ui/field";

export type CardToken = { token: string; last4: string };

type Fields = { number: string; name: string; expiry: string; cvc: string };
type Errors = Partial<Record<keyof Fields, string>>;

// Campo, preenchimento automático do navegador e teclado numérico, na ordem da tela e do foco do primeiro erro.
const SPEC: [keyof Fields, string, boolean][] = [
  ["number", "cc-number", true],
  ["name", "cc-name", false],
  ["expiry", "cc-exp", true],
  ["cvc", "cc-csc", true],
];
const digits = (v: string) => v.replace(/\D/g, "");

/** Valida no navegador (RN-PAG-08); `now` é o relógio da validade, fixado no teste. Devolve a chave da mensagem de cada campo errado. */
export function cardErrors(f: Fields, now: number): Errors {
  const e: Errors = {};
  if (!/^\d{13,19}$/.test(f.number.replace(/\s/g, ""))) e.number = "number";
  if (!f.name.trim()) e.name = "name";
  const m = /^(\d{2})\s*\/\s*(\d{2})$/.exec(f.expiry.trim());
  const month = m ? Number(m[1]) : 0;
  if (!m || month < 1 || month > 12) e.expiry = "expiry";
  else {
    const today = new Date(now);
    const year = 2000 + Number(m[2]);
    if (year < today.getFullYear() || (year === today.getFullYear() && month < today.getMonth() + 1)) e.expiry = "expired";
  }
  if (!/^\d{3,4}$/.test(f.cvc.trim())) e.cvc = "cvc";
  return e;
}

type Props = {
  id: string;
  /** Recebe só o código de uso único e os 4 últimos dígitos; os dados digitados ficam neste componente. */
  onToken: (card: CardToken) => void;
  now?: () => number;
};

// RF-PAG-04, RN-PAG-08 (issue 100, D1): formulário simulado do cartão. Os dados ficam só no navegador; o portal recebe um código de uso único.
// Na Sprint 23 o formulário seguro do provedor substitui este, com a mesma saída (código e 4 últimos dígitos).
export function CardForm({ id, onToken, now = Date.now }: Props) {
  const { t } = useTranslation();
  const [fields, setFields] = useState<Fields>({ number: "", name: "", expiry: "", cvc: "" });
  const [errors, setErrors] = useState<Errors>({});
  const refs = useRef<Partial<Record<keyof Fields, HTMLInputElement | null>>>({});

  function submit(e: FormEvent) {
    e.preventDefault();
    const found = cardErrors(fields, now());
    setErrors(found);
    const first = SPEC.map(([k]) => k).find((k) => found[k]);
    if (first) {
      refs.current[first]?.focus();
      return;
    }
    const last4 = digits(fields.number).slice(-4);
    onToken({ token: `sim-card-${last4}-${crypto.randomUUID()}`, last4 });
  }

  const input = ([key, autoComplete, numeric]: (typeof SPEC)[number]) => (
    <Field key={key} label={t(`portalCardPayment.${key}`)} required error={errors[key] && t(`portalCardPayment.errors.${errors[key]}`)}>
      {(control) => (
        <Input
          {...control}
          ref={(el) => {
            refs.current[key] = el;
          }}
          autoComplete={autoComplete}
          inputMode={numeric ? "numeric" : undefined}
          value={fields[key]}
          onChange={(e) => setFields((f) => ({ ...f, [key]: e.target.value }))}
        />
      )}
    </Field>
  );

  return (
    <form id={id} onSubmit={submit} noValidate className="flex flex-col gap-4">
      {SPEC.slice(0, 2).map(input)}
      <div className="grid grid-cols-2 gap-4">{SPEC.slice(2).map(input)}</div>
    </form>
  );
}
