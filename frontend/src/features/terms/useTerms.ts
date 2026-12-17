import { api } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";

export type TermsKind = "ENROLLMENT" | "IMAGE_USE";

// Espelham TermsVersion, TermsView e TermsPublishInput do OpenAPI (docs/openapi.yaml).
export interface TermsVersion {
  version: number;
  body: string;
  reaccept: boolean;
  publishedAt: string | null;
  publishedBy: string | null;
  acceptances: number;
}
export interface TermsUnitPreview {
  id: string;
  name: string;
  values: Record<string, string>;
  missing: string[];
}
export interface TermsView {
  canManage: boolean;
  current: TermsVersion;
  versions: TermsVersion[];
  units: TermsUnitPreview[];
}
export interface TermsInput {
  body: string;
  reaccept: boolean;
}

// Termo de Configurações › Termos (RF-MAT-05). O servidor decide quem acessa (403) e quem publica (canManage).
export function useTerms(kind: TermsKind) {
  const q = useApiQuery<TermsView>(`/organization/terms/${kind}`);
  const status = q.status === "ready" ? "ready" : q.status === "forbidden" ? "forbidden" : q.status === "loading" ? "loading" : "error";

  return {
    status,
    data: q.data,
    retry: q.reload,
    // Erros sobem (ApiError) para a tela mostrar; a atual e o histórico refletem a nova versão sem recarregar.
    publish: async (input: TermsInput) => {
      const created = await api<TermsVersion>(`/organization/terms/${kind}/versions`, { method: "POST", body: input });
      q.setData((d) => (d ? { ...d, current: created, versions: [created, ...d.versions] } : d));
    },
  } as const;
}
