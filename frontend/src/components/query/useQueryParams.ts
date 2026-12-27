import { createContext, useCallback, useContext, useEffect, useRef } from "react";
import { useSearchParams } from "react-router";
import { hideTerm, showTerm } from "./searchTerms";

/** Prefixo dos parâmetros de uma lista que divide o endereço com outra (ex.: aba "Envios"): `q` vira `envios.q`, e limpar só apaga os dela. */
export const QueryPrefix = createContext("");

// RNF-27: estado da consulta no endereço, lido e escrito pelo roteador. Valores inválidos viram o padrão na leitura.
export function useQueryParams() {
  const [params, setParams] = useSearchParams();
  const prefix = useContext(QueryPrefix);
  // A busca (`q`) com CPF ou telefone vai ao endereço como senha; quem lê e grava por aqui só vê o termo.
  const get = (k: string) => (k === "q" ? showTerm(params.get(prefix + k) ?? "") : (params.get(prefix + k) ?? ""));

  // `set` e `clear` têm identidade estável: abrir um painel (rota-filha) não pode refazer a busca da lista.
  // `latest` é o endereço mais novo: duas chamadas seguidas (ex.: trocar a modalidade e limpar o nível) se somam.
  const latest = useRef({ params, setParams });
  useEffect(() => {
    latest.current = { params, setParams };
  });

  // Mudar qualquer filtro volta para a página 1, salvo quando a própria página é mudada.
  const set = useCallback((changes: Record<string, string>, replace = false) => {
    const next = new URLSearchParams(latest.current.params);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(prefix + k, k === "q" ? hideTerm(v) : v);
      else next.delete(prefix + k);
    }
    if (!("pagina" in changes)) next.delete(`${prefix}pagina`);
    latest.current.params = next;
    latest.current.setParams(next, { replace });
  }, [prefix]);

  const clear = useCallback(() => {
    const next = new URLSearchParams(prefix ? latest.current.params : undefined);
    if (prefix) for (const k of [...next.keys()]) if (k.startsWith(prefix)) next.delete(k);
    latest.current.params = next;
    latest.current.setParams(next);
  }, [prefix]);

  return { get, set, clear };
}
