import type { ReactNode } from "react";

/** Rodapé do modelo Formulário (RNF-59): Cancelar e Salvar fixos embaixo da área central, acima das abas do celular. */
export function FormFooter({ children }: { children: ReactNode }) {
  return <div className="sticky bottom-14 z-20 -mx-4 flex flex-wrap items-center justify-end gap-3 border-t bg-background px-4 py-3 md:bottom-0">{children}</div>;
}
