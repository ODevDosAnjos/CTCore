import { useTranslation } from "react-i18next";
import { api } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";
import { writePlatform } from "./platformWrite";

// Espelha PlatformCatalog e CatalogLevel do OpenAPI (RF-PNL-05).
export interface CatalogLevel {
  name: string;
  color: string;
  secondaryColor: string | null;
  maxDegree: number;
  minAge: number | null;
  maxAge: number | null;
  kids: boolean;
}
export interface PlatformModality {
  id: string;
  name: string;
  organizations: number;
  levels: CatalogLevel[];
}
export interface PlatformModalityRequest {
  id: string;
  name: string;
  note: string | null;
  organization: { id: string; name: string };
  createdAt: string;
}
export interface PlatformCatalog {
  modalities: PlatformModality[];
  requests: PlatformModalityRequest[];
}

export function usePlatformCatalog() {
  const q = useApiQuery<PlatformCatalog>("/platform/modalities");
  return { ...q, status: q.status === "idle" ? ("loading" as const) : q.status };
}

/** Criar e recusar lançam WriteError; a graduação lança o ApiError, para os erros de nível saírem com o texto do servidor. */
export function usePlatformCatalogActions() {
  const { t } = useTranslation();
  return {
    create: (name: string, requestId?: string) => writePlatform(t, "catalog", "/platform/modalities", "POST", { name, requestId }),
    dismiss: (id: string) => writePlatform(t, "catalog", `/platform/modality-requests/${id}/dismissal`, "POST"),
    saveLevels: (id: string, levels: CatalogLevel[]) => api<void>(`/platform/modalities/${id}/default-levels`, { method: "PUT", body: { levels } }),
  };
}
