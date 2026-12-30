import { createContext, useContext, type ReactNode } from "react";
import { api, ApiError } from "@/lib/api";
import { QueryUnitContext, useScopedQuery } from "@/lib/useApiQuery";

// Espelha ReachableUnits do OpenAPI (RF-ORG-05).
export interface ReachableUnit {
  id: string;
  name: string;
  /** URL assinada e temporária da capa; nula sem capa. */
  coverUrl: string | null;
}
type Status = "loading" | "ready" | "forbidden" | "error";
export interface UnitScope {
  status: Status;
  /** A academia tem uma unidade só (issue 1268): vazia quando o vínculo não alcança nenhuma. */
  units: ReachableUnit[];
  /** O id da unidade, ou null quando nada está ao alcance. */
  selected: string | null;
  retry: () => void;
}

const Context = createContext<UnitScope | null>(null);

export function UnitScopeProvider({ children }: { children: ReactNode }) {
  // A chave só leva o vínculo: a unidade ainda não existe neste nível.
  const query = useScopedQuery<{ units: ReachableUnit[] }>(["units", "reachable"], () => api("/units/reachable"));
  const failed: Status | undefined = query.isError && !query.isFetching ? (query.error instanceof ApiError && query.error.status === 403 ? "forbidden" : "error") : undefined;
  const units = query.data?.units ?? [];
  const status: Status = query.data ? "ready" : (failed ?? "loading");
  const value: UnitScope = { status, units, selected: units[0]?.id ?? null, retry: () => void query.refetch() };
  return (
    <Context.Provider value={value}>
      <QueryUnitContext.Provider value={status === "loading" ? null : (value.selected ?? "")}>{children}</QueryUnitContext.Provider>
    </Context.Provider>
  );
}

/** A unidade da academia (RNF-58): sem `unitId` quando o vínculo não alcança nenhuma; o servidor decide o que ele vê. */
export function useSelectedUnit(): { unitId?: string } {
  const { selected } = useUnitScope();
  return selected ? { unitId: selected } : {};
}

export function useUnitScope(): UnitScope {
  const scope = useContext(Context);
  if (!scope) throw new Error("useUnitScope fora do UnitScopeProvider");
  return scope;
}
