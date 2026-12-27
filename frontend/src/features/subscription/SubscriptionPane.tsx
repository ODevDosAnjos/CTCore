import type { ReactNode } from "react";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { isFull, useSubscription, type FullSubscription } from "./useSubscription";

/** Estados da leitura da assinatura. O Administrador recebe só a situação e o aviso: para ele a tela é "sem permissão" (D8, D9). */
export function SubscriptionPane({ children }: { children: (view: FullSubscription) => ReactNode }) {
  const { status, data, reload } = useSubscription();
  if (status === "loading" || status === "idle") return <LoadingState />;
  if (status === "forbidden") return <ForbiddenState />;
  if (!data) return <ErrorState onRetry={reload} />;
  if (!isFull(data)) return <ForbiddenState />;
  return <>{children(data)}</>;
}
