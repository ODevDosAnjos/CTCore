import { createContext, useContext, useEffect } from "react";
import { setWriteForbiddenHandler } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";
import type { FunctionKey, FunctionMap, PermissionMap } from "./types";

// Permissões efetivas do vínculo ativo e funções da academia (GET /permissions); refeitas ao trocar de vínculo, ao voltar à janela, depois de um 403 ou ao tentar de novo.
// Quem lê é só a moldura da gestão (RNF-43, R2): as telas e os guardas leem o contexto com `usePermissions`.
export function useLoadPermissions() {
  const q = useApiQuery<{ permissions: PermissionMap; functions?: FunctionMap }>("/permissions");
  const status = q.status === "ready" ? "ready" : q.status === "loading" ? "loading" : "error";
  // RN-ACE-32: o Dono pode liberar ou tirar uma ação com a tela aberta. Relê quando a pessoa volta à janela e quando uma ação é recusada (403);
  // a tela não pisca, porque o dado anterior fica até a resposta chegar.
  const { reload } = q;
  useEffect(() => {
    const back = () => {
      if (document.visibilityState !== "hidden") reload();
    };
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", back);
    setWriteForbiddenHandler(reload);
    return () => {
      window.removeEventListener("focus", back);
      document.removeEventListener("visibilitychange", back);
      setWriteForbiddenHandler(undefined);
    };
  }, [reload]);
  return { status, permissions: q.data?.permissions, functions: q.data?.functions, retry: q.reload } satisfies PermissionsValue;
}

export interface PermissionsValue {
  status: "loading" | "ready" | "error";
  permissions: PermissionMap | undefined;
  functions?: FunctionMap;
  retry: () => void;
}
export const PermissionsContext = createContext<PermissionsValue | null>(null);

/** Permissões lidas uma vez pela moldura da gestão; sem moldura (portal, telas públicas) o contexto é nulo. */
export const useOptionalPermissions = () => useContext(PermissionsContext);

/** RN-ORG-18: para um pedaço de tela que só existe com a função. Sem moldura ou sem a resposta, vale ligada. */
export const useFunctionOn = (key: FunctionKey) => useOptionalPermissions()?.functions?.[key] !== false;

/**
 * RN-INA-01 (#1275): a academia bloqueia por atraso. Ao contrário de {@link useFunctionOn}, sem a resposta vale desligado: nenhum texto promete bloqueio por
 * engano.
 */
export const useBlockOn = () => useOptionalPermissions()?.functions?.["overdue-block"] === true;

export function usePermissions(): PermissionsValue {
  const value = useContext(PermissionsContext);
  if (!value) throw new Error("usePermissions fora da moldura da gestão");
  return value;
}
