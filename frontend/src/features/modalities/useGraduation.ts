import { api } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";
import type { AgeRange } from "@/features/age-ranges/useAgeRanges";

// Espelham Graduation, GraduationLevel e GraduationUpdate do OpenAPI (docs/openapi.yaml).
export interface GraduationLevel {
  id: string;
  name: string;
  color: string;
  secondaryColor: string | null;
  maxDegree: number;
  minAge: number | null;
  maxAge: number | null;
  kids: boolean;
}
export interface Graduation {
  enabled: boolean;
  requireOriginProof: boolean;
  canManage: boolean;
  levels: GraduationLevel[];
  // issue 633 D3: padrão do catálogo, sem id (vazio quando a modalidade não tem padrão).
  catalogLevels: Omit<GraduationLevel, "id">[];
}
export interface GraduationUpdate {
  enabled: boolean;
  requireOriginProof: boolean;
  levels: (Omit<GraduationLevel, "id"> & { id?: string })[];
}

const NO_RANGES: AgeRange[] = [];

// Sistema de graduação de uma modalidade ativa (RF-MOD-02). O servidor decide quem lê e quem grava (403).
// Com withAgeRanges, quem edita (canManage) recebe também as faixas etárias da organização para agrupar os níveis (issue 633 D6).
export function useGraduation(modalityId: string | null, { withAgeRanges = false } = {}) {
  const g = useApiQuery<Graduation>(modalityId ? `/modalities/${modalityId}/graduation` : null);
  const ages = useApiQuery<{ items: AgeRange[] }>(withAgeRanges && g.data?.canManage ? "/age-ranges" : null);
  const failed = ages.status === "error" || ages.status === "forbidden" || ages.status === "notFound";
  const status = !modalityId ? "idle" : g.status === "ready" ? (ages.status === "loading" ? "loading" : failed ? (ages.status === "forbidden" ? "forbidden" : "error") : "ready") : g.status === "forbidden" ? "forbidden" : g.status === "loading" ? "loading" : "error";
  return {
    status,
    data: status === "ready" ? g.data : undefined,
    ageRanges: ages.data?.items ?? NO_RANGES,
    retry: () => {
      g.reload();
      if (failed) ages.reload();
    },
    // Erros sobem (ApiError) para a janela mostrar no campo apontado.
    save: (body: GraduationUpdate) => api<Graduation>(`/modalities/${modalityId}/graduation`, { method: "PUT", body }),
  } as const;
}
