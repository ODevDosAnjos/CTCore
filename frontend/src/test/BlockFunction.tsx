import type { ReactNode } from "react";
import { PermissionsContext } from "@/features/permissions/usePermissions";

/** Provedor de teste: a academia bloqueia por atraso (RN-INA-01), sem precisar da moldura nem de GET /permissions. */
export function BlockFunction({ on = true, children }: { on?: boolean; children: ReactNode }) {
  return <PermissionsContext.Provider value={{ status: "ready", permissions: undefined, functions: { "overdue-block": on }, retry: () => {} }}>{children}</PermissionsContext.Provider>;
}
