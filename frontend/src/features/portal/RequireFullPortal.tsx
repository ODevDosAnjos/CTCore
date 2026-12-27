import type { ReactNode } from "react";
import { Navigate } from "react-router";
import { usePortalShell } from "./usePortalShell";

// R4/CA9: Agenda e Avisos não existem no portal reduzido; abrir pelo endereço leva ao Financeiro. A barreira dos dados é do servidor (PortalShell.reduced).
// Fica dentro da guarda de perfil da rota: a gestão não tem portal para ler e vê "área indisponível" antes de chegar aqui.
// A moldura já leu o portal (só mostra a área central depois), então aqui não há leitura própria.
export function RequireFullPortal({ children }: { children: ReactNode }) {
  const shell = usePortalShell();
  return shell.data?.reduced ? <Navigate to="/portal/financeiro" replace /> : <>{children}</>;
}
