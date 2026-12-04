import { createContext, useContext, useEffect } from "react";
import type { To } from "react-router";

/** Trecho da trilha: com `to`, vira link. O último é a tela atual. */
export type TrailPart = { label: string; to?: To };
/** Trilha que a tela dá à moldura: os trechos depois do item do menu e, se quiser, o destino do link do item (a lista com a consulta). */
export type ScreenTrail = { list?: To; parts: TrailPart[] };

export const ScreenTrailContext = createContext<(trail: ScreenTrail | undefined) => void>(() => {});

// RNF-59 (D1): a tela conta à moldura o nome do registro, que só existe depois do GET; sai da trilha quando a tela desmonta.
export function useScreenTrail(trail: ScreenTrail) {
  const set = useContext(ScreenTrailContext);
  const key = JSON.stringify(trail);
  useEffect(() => {
    set(JSON.parse(key) as ScreenTrail);
    return () => set(undefined);
  }, [key, set]);
}
