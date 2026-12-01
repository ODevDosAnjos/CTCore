import { OTHER, REASON_CODES, REASON_TEXT_MAX, REASON_TEXT_MIN, type ReasonContext } from "@/features/reasons/reasons";
import ptBR from "@/i18n/pt-BR.json";

/** RNF-47: a mesma validação do servidor (`Reasons.validate`): código do contexto ou "Outro" com texto de 3 a 200. Devolve o erro (campo e mensagem) ou null. */
export function reasonCheck(context: ReasonContext, code: unknown, text: unknown, opts: { optional?: boolean; codeField?: string; textField?: string } = {}): { field: string; message: string } | null {
  const codeField = opts.codeField ?? "reason";
  const textField = opts.textField ?? "reasonText";
  const c = typeof code === "string" ? code.trim() : "";
  if (!c) return opts.optional ? null : { field: codeField, message: "obrigatório" };
  if (c !== OTHER && !(REASON_CODES[context] as readonly string[]).includes(c)) return { field: codeField, message: "motivo inválido" };
  if (c !== OTHER) return null;
  const t = typeof text === "string" ? text.trim() : "";
  return t.length < REASON_TEXT_MIN || t.length > REASON_TEXT_MAX ? { field: textField, message: `de ${REASON_TEXT_MIN} a ${REASON_TEXT_MAX} caracteres` } : null;
}

/** O que o servidor guarda de um motivo validado: o texto só existe no "Outro". */
export const reasonStored = (code: unknown, text: unknown): { reason: string | null; reasonText: string | null } => {
  const c = typeof code === "string" && code.trim() ? code.trim() : null;
  return { reason: c, reasonText: c === OTHER && typeof text === "string" ? text.trim() : null };
};

/** O texto que o servidor guarda para exibir: o do "Outro" ou o rótulo do código (dia sem aula, onde o aviso e as aulas leem a coluna). */
export const reasonDisplay = (code: unknown, text: unknown): string => {
  const c = typeof code === "string" ? code.trim() : "";
  if (c === OTHER) return typeof text === "string" ? text.trim() : "";
  return (ptBR.reasons as Record<string, string>)[c] ?? c;
};
