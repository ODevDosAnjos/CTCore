import { createContext, useCallback, useContext } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { useActiveLinkId } from "@/features/auth/SessionProvider";
import { queryClient } from "@/lib/queryClient";

/** Unidade escolhida no topo; o `UnitScopeProvider` a informa. Vazio fora dele (ex.: páginas públicas); `null` enquanto as unidades carregam (as consultas esperam). */
export const QueryUnitContext = createContext<string | null>("");

/** Prefixo de toda chave de consulta: `[vínculo ativo, unidade escolhida]` (R5). */
export function useQueryScope() {
  return [useActiveLinkId(), useContext(QueryUnitContext)] as const;
}

/** Consulta por função, com o escopo na chave. */
export function useScopedQuery<T>(parts: readonly unknown[], fn: () => Promise<T>, enabled = true, keep = false, extra: { meta?: Record<string, unknown>; structuralSharing?: (old: unknown, next: unknown) => unknown } = {}) {
  const scope = useQueryScope();
  // `keep`: enquanto a chave nova carrega, o dado da anterior fica à mão (`isPlaceholderData`).
  return useQuery({ queryKey: [...scope, ...parts], queryFn: fn, enabled: enabled && scope[1] !== null, placeholderData: keep ? keepPreviousData : undefined, ...extra }, queryClient);
}

export type ApiQueryStatus = "idle" | "loading" | "ready" | "forbidden" | "notFound" | "error";

/** GET de `path` guardado em cache; 403 vira "forbidden", 404 "notFound", o resto "error". `path` nulo não faz pedido. */
/** quiet: a escrita marca a consulta como velha mas nao a refaz na hora. merge: decide o que fica quando a busca nova chega (old e o dado guardado). */
export function useApiQuery<T>(path: string | null, keep = false, opts: { quiet?: boolean; merge?: (old: T | undefined, next: T) => T } = {}) {
  const scope = useQueryScope();
  const q = useScopedQuery<T>(["get", path], () => api<T>(path!), path !== null, keep, { meta: { quiet: opts.quiet }, structuralSharing: opts.merge as ((o: unknown, n: unknown) => unknown) | undefined });
  const code = q.error instanceof ApiError ? q.error.status : 0;
  const status: ApiQueryStatus =
    path === null ? "idle" : q.data !== undefined && !q.isPlaceholderData ? "ready" : q.isError ? (code === 403 ? "forbidden" : code === 404 ? "notFound" : "error") : "loading";
  const { refetch } = q;
  const reload = useCallback(() => void refetch(), [refetch]);
  const refresh = useCallback(async () => void (await refetch()), [refetch]);
  // Ajuste imediato do dado guardado (ex.: depois de gravar, antes da busca nova chegar).
  const setData = (fn: (d: T | undefined) => T | undefined) => void queryClient.setQueryData<T>([...scope, "get", path], fn);
  return { status, data: q.isPlaceholderData ? undefined : q.data, last: q.data, reload, refresh, setData };
}
