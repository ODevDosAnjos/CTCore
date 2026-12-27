import { createContext, useContext, useEffect } from "react";
import { useApiQuery } from "@/lib/useApiQuery";

// Espelha PortalShell do OpenAPI (docs/openapi.yaml).
export interface PortalShellData {
  organization: { name: string; logoUrl: string | null };
  reduced: boolean;
  unreadAnnouncements: number;
  /** Unidade do rodapé e do contato (reduzido: a de cadastro); nulo sem aluno matriculado. Opcional só para os testes que montam a moldura sem ela. */
  unit?: { name: string; address: string | null; phone: string | null; email?: string | null } | null;
  /** Unidades da pessoa para a barra (issue 954): dos alunos ligados ou, no Professor, onde dá aula. Opcional só para os testes que montam a moldura sem elas. */
  units?: { id: string; name: string; coverUrl: string | null }[];
}

/** D5: a moldura é lida na abertura e a cada 60 s (mesmo ritmo do sino da gestão). */
export const SHELL_POLL_MS = 60_000;

const REFRESH = "portal-shell-refresh";

/** Quem grava leitura de aviso pede a releitura do sino sem esperar os 60 s. */
export const refreshPortalShell = () => window.dispatchEvent(new Event(REFRESH));

/** `unitId`: a unidade escolhida na barra; o servidor a usa no rodapé e ignora a que não é da pessoa. */
export function useLoadPortalShell(unitId?: string) {
  const q = useApiQuery<PortalShellData>(unitId ? `/portal/shell?unitId=${encodeURIComponent(unitId)}` : "/portal/shell", true);
  const { reload } = q;
  useEffect(() => {
    const timer = setInterval(reload, SHELL_POLL_MS);
    window.addEventListener(REFRESH, reload);
    return () => {
      clearInterval(timer);
      window.removeEventListener(REFRESH, reload);
    };
  }, [reload]);
  // O dado guardado fica na tela durante a busca nova (e se ela falhar).
  const data = q.data ?? q.last;
  const status = data ? "ready" : q.status === "forbidden" ? "forbidden" : q.status === "loading" || q.status === "idle" ? "loading" : "error";
  return { status, data, retry: reload } as const;
}

export type PortalShellState = ReturnType<typeof useLoadPortalShell>;

export const PortalShellContext = createContext<PortalShellState | null>(null);

/** Lê a moldura do portal já carregada; só funciona dentro da `PortalShell` (ou do provedor de teste). */
export function usePortalShell(): PortalShellState {
  const value = useContext(PortalShellContext);
  if (!value) throw new Error("usePortalShell fora da moldura do portal");
  return value;
}
