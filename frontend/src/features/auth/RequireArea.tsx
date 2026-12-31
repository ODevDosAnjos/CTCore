import type { ReactNode } from "react";
import { Navigate } from "react-router";
import { useOptionalPermissions } from "@/features/permissions/usePermissions";
import { canAccess, routeById, teacherGoesHome, type AppRoute } from "@/routes";
import { AreaUnavailablePage } from "./AreaUnavailablePage";
import { FunctionOffPage } from "./FunctionOffPage";
import { useSession } from "./SessionProvider";

// Guarda de uma rota do mapa (`routes.ts`): a mesma regra do menu (D1). Nega sem redirecionar (D1 da #8); sem vínculo ativo também nega (CA4).
// Exceção (issue 789, R6): o Professor que abre endereço de gestão ou de portal vai ao Início dele; rota dele sem a permissão mostra "sem acesso".
// A moldura (gestão ou Professor) já leu as permissões (R2); aqui só se lê o contexto.
export function RequireArea({ route, children }: { route: AppRoute; children: ReactNode }) {
  const { state } = useSession();
  const value = useOptionalPermissions();
  const permissions = value?.permissions;
  if (state.status !== "ready") return null;
  const { links, activeLinkId, platform } = state.session;
  // RF-PNL-01: a equipe da plataforma que abre um endereço da gestão ou do portal cai no painel dela.
  if (platform && !links.length) return <Navigate to={routeById("platformHome").path} replace />;
  const role = links.find((l) => l.id === activeLinkId)?.role;
  if (teacherGoesHome(route, role)) return <Navigate to="/" replace />;
  if (!canAccess(route, role, permissions)) return <AreaUnavailablePage />;
  // RN-ORG-18: tem a permissão e só a função barra.
  return canAccess(route, role, permissions, value?.functions) ? children : <FunctionOffPage owner={role === "COORDINATOR"} />;
}
