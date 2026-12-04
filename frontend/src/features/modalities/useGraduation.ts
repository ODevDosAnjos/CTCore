import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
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

type Loaded = {
  key: string;
  data?: Graduation;
  ageRanges?: AgeRange[];
  forbidden?: boolean;
};

// Sistema de graduação de uma modalidade ativa (RF-MOD-02). O servidor decide quem lê e quem grava (403).
// Com withAgeRanges, quem edita (canManage) recebe também as faixas etárias da organização para agrupar os níveis (issue 633 D6).
export function useGraduation(
  modalityId: string | null,
  { withAgeRanges = false } = {},
) {
  const [tick, setTick] = useState(0);
  const [done, setDone] = useState<Loaded>();
  const key = `${modalityId}:${tick}`;

  useEffect(() => {
    if (!modalityId) return;
    let alive = true;
    api<Graduation>(`/modalities/${modalityId}/graduation`)
      .then(async (data) => {
        const ageRanges =
          withAgeRanges && data.canManage
            ? (await api<{ items: AgeRange[] }>("/age-ranges")).items
            : undefined;
        return { data, ageRanges };
      })
      .then(
        ({ data, ageRanges }) => alive && setDone({ key, data, ageRanges }),
        (e) =>
          alive &&
          setDone({
            key,
            forbidden: e instanceof ApiError && e.status === 403,
          }),
      );
    return () => {
      alive = false;
    };
  }, [modalityId, key, withAgeRanges]);

  const current = done?.key === key ? done : undefined;
  return {
    status: !modalityId
      ? "idle"
      : !current
        ? "loading"
        : current.data
          ? "ready"
          : current.forbidden
            ? "forbidden"
            : "error",
    data: current?.data,
    ageRanges: current?.ageRanges ?? [],
    retry: () => setTick((n) => n + 1),
    // Erros sobem (ApiError) para a janela mostrar no campo apontado.
    save: (body: GraduationUpdate) =>
      api<Graduation>(`/modalities/${modalityId}/graduation`, {
        method: "PUT",
        body,
      }),
  } as const;
}
