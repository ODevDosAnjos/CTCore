import { createContext, useContext, useEffect, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "@/components/ui/toast";
import { setReadOnlyHandler } from "@/lib/api";
import { invalidateAll } from "@/lib/queryClient";
import { useSubscription } from "./useSubscription";

// RF-ASS-05: com a assinatura em Somente leitura, o `Button` que escreve fica desabilitado com o motivo. É ajuda; a barreira é o servidor (D5 da issue 127).
export const ReadOnlyContext = createContext(false);
export const useReadOnly = () => useContext(ReadOnlyContext);
/** `value={false}` libera a árvore (tela Assinatura, livre no servidor). */
export const ReadOnlyFree = ({ children }: { children: ReactNode }) => <ReadOnlyContext.Provider value={false}>{children}</ReadOnlyContext.Provider>;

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
  return <ReadOnlyContext.Provider value={data?.status === "READ_ONLY"}>{children}</ReadOnlyContext.Provider>;
}
