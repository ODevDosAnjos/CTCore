import type { ReactNode } from "react";
import { ErrorState, LoadingState } from "@/components/states";
import { PermissionsContext, useLoadPermissions } from "@/features/permissions/usePermissions";
import { UnitScopeProvider } from "@/features/units/UnitScopeProvider";

// issue 789 (D1, D7): o Professor usa a moldura do portal, mas as telas de Agenda e de comunicado leem as permissões e o alcance de unidades da gestão.
// Esta camada lê `/permissions` uma vez e os entrega; sem seletor de unidade na barra, o escopo serve só às telas que escolhem a unidade pelo destino.
export function TeacherProviders({ children }: { children: ReactNode }) {
  const perms = useLoadPermissions();
  if (!perms.permissions) {
    return (
      <main className="mx-auto max-w-md px-4 py-6">
        {perms.status === "loading" ? <LoadingState /> : <ErrorState onRetry={perms.retry} />}
      </main>
    );
  }
  return (
    <PermissionsContext.Provider value={perms}>
      <UnitScopeProvider>{children}</UnitScopeProvider>
    </PermissionsContext.Provider>
  );
}
