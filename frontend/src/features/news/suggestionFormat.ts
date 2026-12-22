// RF-AJU-06 (issue 797): regras do formulário de sugestão (as mesmas do servidor) e a lista fechada de áreas e situações.
export const SUGGESTION_AREAS = ["home", "operation", "people", "finance", "reports", "settings"] as const;
export const SUGGESTION_STATUSES = ["RECEIVED", "IN_REVIEW", "PLANNED", "DONE", "WONT_DO"] as const;
export const SUGGESTION_MIN = 10;
export const SUGGESTION_MAX = 1000;

export type Suggestion = { id: string; area: string; text: string; status: string; createdAt: string };

/** Texto aparado de 10 a 1000 caracteres; senão, `null`. */
export function cleanSuggestionText(text: string): string | null {
  const t = text.trim();
  return t.length >= SUGGESTION_MIN && t.length <= SUGGESTION_MAX ? t : null;
}
