/** O que as telas de leitura mostram: o texto do "Outro" (ou o texto antigo, sem código) ou o rótulo do código. */
export function reasonLabel(t: (key: string) => string, code?: string | null, text?: string | null): string {
  if (text) return text;
  return code ? t(`reasons.${code}`) : "";
}
