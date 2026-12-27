import { useEffect, useRef, useState } from "react";
import { revealError } from "./revealError";

type Errors = Record<string, string | undefined>;

/**
 * Erro só depois de usar (RNF-50): `validate` devolve os erros dos valores atuais a cada renderização;
 * `error(nome)` os mostra para o campo que perdeu o foco (`touch`) ou depois de `touchAll()`, e o erro some
 * sozinho quando o valor fica válido. `touchAll()` devolve true se há erro e leva o foco ao primeiro campo com erro, no meio da tela.
 */
export function useFormErrors(validate: () => Errors) {
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set());
  const [all, setAll] = useState(false);
  const focusNext = useRef(false);
  const errors = validate();
  useEffect(() => {
    if (!focusNext.current) return;
    focusNext.current = false;
    revealError(document);
  });
  const error = (name: string) => (all || touched.has(name) ? errors[name] : undefined);
  return {
    error,
    /** Todos os erros que já podem aparecer, no formato que as telas esperam em `errors`. */
    visible: Object.fromEntries(Object.keys(errors).flatMap((k) => (error(k) ? [[k, error(k)!]] : []))) as Record<string, string>,
    touch: (name: string) => setTouched((s) => (s.has(name) ? s : new Set(s).add(name))),
    touchAll: () => {
      const failed = Object.values(errors).some(Boolean);
      focusNext.current = failed;
      setAll(true);
      return failed;
    },
    reset: () => {
      setTouched(new Set());
      setAll(false);
    },
  };
}
