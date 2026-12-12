import { api } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";

// Espelha UnitSummary do OpenAPI (docs/openapi.yaml).
export interface UnitSummary {
  id: string;
  name: string;
  shortName: string;
  shortNameAdjusted: boolean;
  city: string | null;
  activeStudents: number;
  administrators: { name: string }[];
  active: boolean;
  deactivatedAt: string | null;
}

// Espelha NewUnit e NewUnitResult do OpenAPI (RF-ORG-03).
export interface NewUnit {
  name: string;
  postalCode?: string;
  address?: string;
  city?: string;
  latitude?: number;
  longitude?: number;
  phone?: string;
  email?: string;
  whatsapp?: string;
  administrator?: { name: string; email: string };
}
export interface NewUnitResult {
  unit: UnitSummary;
  invite: "NONE" | "SENT" | "FAILED";
}

export const MAX_UNITS = 10;
export const createUnit = (body: NewUnit) => api<NewUnitResult>("/units", { method: "POST", body });

export function useUnits() {
  const q = useApiQuery<UnitSummary[]>("/units");
  return {
    status: q.status === "ready" ? "ready" : q.status === "forbidden" ? "forbidden" : q.status === "loading" || q.status === "idle" ? "loading" : "error",
    units: q.data,
    retry: q.reload,
    refresh: q.refresh,
  } as const;
}
