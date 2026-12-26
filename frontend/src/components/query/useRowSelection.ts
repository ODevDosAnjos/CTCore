import { useState } from "react";

/** Máximo de linhas por ação em lote (D7). */
export const MAX_SELECTED = 100;

/**
 * Seleção das listas (issue 799): id -> linha, para as ações citarem quem foi marcado. Vale entre páginas e filtros;
 * zera quando `scope` (a unidade escolhida) muda e com `clear` (depois de uma ação concluída).
 */
export function useRowSelection<T extends { id: string }>(scope?: string) {
  const [state, setState] = useState({ scope, map: new Map<string, T>() });
  if (state.scope !== scope) setState({ scope, map: new Map() });
  const map = state.map;
  const update = (fn: (m: Map<string, T>) => Map<string, T>) => setState((s) => ({ ...s, map: fn(s.map) }));
  return {
    rows: [...map.values()],
    keys: [...map.keys()],
    count: map.size,
    tooMany: map.size > MAX_SELECTED,
    has: (id: string) => map.has(id),
    toggle: (row: T) =>
      update((m) => {
        const next = new Map(m);
        if (!next.delete(row.id)) next.set(row.id, row);
        return next;
      }),
    /** Caixas da tabela: recebe as chaves marcadas e as linhas da página. */
    select: (keys: string[], pageRows: T[]) =>
      update((m) => {
        const next = new Map<string, T>();
        for (const k of keys) {
          const row = m.get(k) ?? pageRows.find((r) => r.id === k);
          if (row) next.set(k, row);
        }
        return next;
      }),
    clear: () => update(() => new Map()),
  };
}
