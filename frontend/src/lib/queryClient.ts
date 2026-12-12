import { QueryClient } from "@tanstack/react-query";
import { setWriteDoneHandler } from "@/lib/api";

// Cache de consultas só em memória (nada em localStorage). `staleTime` 0: voltar a uma tela mostra o guardado e busca por trás (D4).
// Sem tentativas automáticas, para o estado de erro aparecer na hora, como antes.
export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 0, gcTime: 5 * 60_000, retry: false, refetchOnWindowFocus: false } },
});

/** Marca tudo como velho; as consultas na tela buscam de novo (D2). Consulta que só tem erro fica de fora: refeita, ela voltaria a "carregando" e remontaria a tela. */
export const invalidateAll = () => {
  void queryClient.invalidateQueries({ predicate: (q) => q.state.data !== undefined && !q.meta?.quiet });
  void queryClient.invalidateQueries({ predicate: (q) => q.state.data !== undefined && !!q.meta?.quiet, refetchType: "none" });
};
/** Esvazia o cache (troca de vínculo, saída da conta). */
export const clearQueries = () => queryClient.clear();

// Toda escrita bem-sucedida de `api()` invalida o que ficou velho (R4).
setWriteDoneHandler(invalidateAll);
