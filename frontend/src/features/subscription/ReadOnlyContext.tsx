import { createContext, useContext, useEffect, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "@/components/ui/toast";
import { useOptionalSession } from "@/features/auth/SessionProvider";
import { setReadOnlyHandler } from "@/lib/api";
import { invalidateAll } from "@/lib/queryClient";
import { useSubscription } from "./useSubscription";

// RF-ASS-05: com a assinatura em Somente leitura, o `Button` que escreve fica desabilitado com o motivo. É ajuda; a barreira é o servidor (D5 da issue 127).
// Um texto no lugar de `true` é o motivo de outro somente leitura: o modo suporte sem liberação (RN-PNL-03).
export const ReadOnlyContext = createContext<boolean | string>(false);
export const useReadOnly = () => useContext(ReadOnlyContext);
/** Libera a árvore da assinatura (tela Assinatura, livre no servidor); o somente consulta do suporte continua valendo. */
export const ReadOnlyFree = ({ children }: { children: ReactNode }) => {
  const readOnly = useReadOnly();
  return <ReadOnlyContext.Provider value={typeof readOnly === "string" ? readOnly : false}>{children}</ReadOnlyContext.Provider>;
};

/** Dentro da moldura da gestão (precisa do escopo de consulta e do ToastProvider). Só a situação lida por `useSubscription`, a mesma consulta da faixa. */
export function ReadOnlyProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { data } = useSubscription();
  // R4: a situação mudou com a tela aberta e o servidor recusou; avisa e recarrega a situação para os botões acompanharem.
  useEffect(() => {
    setReadOnlyHandler(() => {
      toast.warn(t("subscription.readOnly.toast"));
      invalidateAll();
    });
    return () => setReadOnlyHandler(undefined);
  }, [toast, t]);
  const session = useOptionalSession()?.state;
  const support = session?.status === "ready" ? session.session.support : undefined;
  return <ReadOnlyContext.Provider value={support && !support.canWrite ? t("support.readOnlyReason") : data?.status === "READ_ONLY"}>{children}</ReadOnlyContext.Provider>;
}
