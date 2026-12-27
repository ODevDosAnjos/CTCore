import { api } from "@/lib/api";
import { useScopedQuery } from "@/lib/useApiQuery";
import type { Suggestion } from "./suggestionFormat";

export type SuggestionPage = { items: Suggestion[]; page: number; size: number; total: number };

/** GET /suggestions: só as da própria conta na organização ativa; a escrita invalida a consulta (o cliente recarrega a lista). */
export function useSuggestions(page: number, size: number) {
  return useScopedQuery<SuggestionPage>(["suggestions", page, size], () => api<SuggestionPage>(`/suggestions?page=${page}&size=${size}`), true, true);
}

export const sendSuggestion = (body: { area: string; text: string }) => api<Suggestion>("/suggestions", { method: "POST", body });
