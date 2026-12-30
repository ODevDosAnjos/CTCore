import { Navigate, useLocation } from "react-router";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { hrefOf } from "@/routes";
import { useUnitScope } from "./UnitScopeProvider";

// Endereços sem unidade (item 746, D7): ela vem de `?unidade=` ou é a da academia. Sem nenhuma, vai para a lista.
export function LegacyUnitRedirect({ to }: { to: "unitSettings" | "permissionsTable" }) {
  const scope = useUnitScope();
  const params = new URLSearchParams(useLocation().search);
  if (scope.status === "loading") return <LoadingState />;
  if (scope.status === "forbidden") return <ForbiddenState />;
  if (scope.status === "error") return <ErrorState onRetry={scope.retry} />;
  const id = params.get("unidade") || scope.selected;
  params.delete("unidade");
  if (!id) return <Navigate to={hrefOf("units")} replace />;
  return <Navigate to={{ pathname: hrefOf(to, { id }), search: params.toString() }} replace />;
}
