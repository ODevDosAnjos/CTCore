import { createContext, useContext } from "react";
import { useApiQuery } from "@/lib/useApiQuery";
import type { PermissionMap } from "./types";

// Permissões efetivas do vínculo ativo (GET /permissions); refeitas ao trocar de vínculo ou ao tentar de novo.
// Quem lê é só a moldura da gestão (RNF-43, R2): as telas e os guardas leem o contexto com `usePermissions`.
export function useLoadPermissions() {
  const q = useApiQuery<{ permissions: PermissionMap }>("/permissions");
  const status = q.status === "ready" ? "ready" : q.status === "loading" ? "loading" : "error";
  return { status, permissions: q.data?.permissions, retry: q.reload } as const;
}

export type PermissionsValue = ReturnType<typeof useLoadPermissions>;
export const PermissionsContext = createContext<PermissionsValue | null>(null);

/** Permissões lidas uma vez pela moldura da gestão; sem moldura (portal, telas públicas) o contexto é nulo. */
export const useOptionalPermissions = () => useContext(PermissionsContext);

export function usePermissions(): PermissionsValue {
  const value = useContext(PermissionsContext);
  if (!value) throw new Error("usePermissions fora da moldura da gestão");
  return value;
}
