import { useEffect, useState } from "react";
import { useApiQuery } from "@/lib/useApiQuery";
import type { SearchResult } from "./types";

export const MIN_TERM = 2;
const DELAY_MS = 250;

/** RF-BUS-01: busca no servidor depois de 250 ms sem digitar. Menos de 2 letras não busca. */
export function useGlobalSearch(term: string) {
  const [settled, setSettled] = useState(term);
  useEffect(() => {
    const id = setTimeout(() => setSettled(term), DELAY_MS);
    return () => clearTimeout(id);
  }, [term]);
  const q = settled.trim();
  const path = q.length >= MIN_TERM ? `/search?q=${encodeURIComponent(q)}` : null;
  const query = useApiQuery<SearchResult>(path);
  // Digitou e o atraso ainda não passou: a resposta em tela é da busca anterior.
  const waiting = term.trim() !== q && term.trim().length >= MIN_TERM;
  return { ...query, status: waiting ? ("loading" as const) : query.status, data: waiting ? undefined : query.data };
}
