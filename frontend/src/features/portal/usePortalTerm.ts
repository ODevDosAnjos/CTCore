import { api } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";

// Espelha PortalTermPending do OpenAPI (docs/openapi.yaml).
export interface PortalTermPending {
  id: string;
  name: string;
  term: { version: number; body: string; hash?: string };
  imageUse: { version: number; body: string; granted: boolean };
}

// Termos pendentes que a conta aceita (RN-MAT-11, RN-POR-03). O servidor decide quem aceita; o front só mostra.
export function usePortalTerm() {
  const { status, data, reload } = useApiQuery<PortalTermPending[]>("/portal/term");
  return {
    status: status === "idle" ? "loading" : status === "notFound" ? "error" : status,
    data,
    retry: reload,
    // Erros sobem (ApiError) para a tela mostrar; a escrita invalida o cache e a lista é lida de novo.
    accept: async (p: PortalTermPending, imageUse: boolean) => {
      await api(`/portal/students/${p.id}/term-acceptance`, { method: "POST", body: { version: p.term.version, hash: p.term.hash, imageUse } });
    },
  };
}
