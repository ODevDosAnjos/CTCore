import { createContext, useContext, type ReactNode } from "react";
import { api, ApiError } from "@/lib/api";
import { QueryUnitContext, useScopedQuery } from "@/lib/useApiQuery";
import type { CurrentUnit } from "./useUnitSettings";

type Status = "loading" | "ready" | "forbidden" | "error";
export interface UnitScope {
  status: Status;
  /** A academia tem uma unidade só (issue 1268): nula quando o vínculo não alcança nenhuma. */
  unit: CurrentUnit | null;
  retry: () => void;
}

const Context = createContext<UnitScope | null>(null);

// 404 é "sem unidade ao alcance", uma resposta como outra: fica no cache e é relida depois de cada escrita.
const readUnit = () =>
  api<CurrentUnit>("/units/current").catch((e: unknown) => {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  });

export function UnitScopeProvider({ children }: { children: ReactNode }) {
  // A chave só leva o vínculo: a unidade ainda não existe neste nível.
  const query = useScopedQuery<CurrentUnit | null>(["units", "current"], readUnit);
  const failed: Status | undefined = query.isError && !query.isFetching ? (query.error instanceof ApiError && query.error.status === 403 ? "forbidden" : "error") : undefined;
  const unit = query.data ?? null;
  const status: Status = query.data !== undefined ? "ready" : (failed ?? "loading");
  const value: UnitScope = { status, unit, retry: () => void query.refetch() };
  return (
    <Context.Provider value={value}>
      <QueryUnitContext.Provider value={status === "loading" ? null : (unit?.id ?? "")}>{children}</QueryUnitContext.Provider>
    </Context.Provider>
  );
}

/** O id da unidade da academia, para o que o contrato ainda pede (RNF-58). Sem `unitId` quando o vínculo não alcança nenhuma: nunca vale como "todas". */
export function useSelectedUnit(): { unitId?: string } {
  const { unit } = useUnitScope();
  return unit ? { unitId: unit.id } : {};
}

export function useUnitScope(): UnitScope {
  const scope = useContext(Context);
  if (!scope) throw new Error("useUnitScope fora do UnitScopeProvider");
  return scope;
}
