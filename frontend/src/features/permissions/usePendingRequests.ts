import { useApiQuery } from "@/lib/useApiQuery";

// Fica quieto depois de escritas (o selo so se atualiza na proxima abertura, como antes da camada de cache).
// Contador do item Pedidos: pede só 1 linha e lê `total`. Só consulta se o item está no menu; 403 ou falha: sem contador.
export function usePendingRequests(enabled: boolean) {
  const { data } = useApiQuery<{ total: number }>(enabled ? "/portal-requests?page=1&size=1" : null, false, { quiet: true });
  return enabled ? (data?.total ?? 0) : 0;
}
