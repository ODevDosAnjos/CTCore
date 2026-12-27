import { useEffect, useRef, type ReactNode } from "react";
import { alertsIn, revealError } from "@/components/fields/revealError";

/**
 * Rodapé do modelo Formulário (RNF-59): Cancelar e Salvar fixos embaixo da área central, acima das abas do celular.
 * Quando a gravação termina (`aria-busy` do formulário volta de `true`), leva ao erro que ela deixou: nenhuma tela precisa chamar.
 */
export function FormFooter({ children }: { children: ReactNode }) {
  const bar = useRef<HTMLDivElement>(null);
  const before = useRef<HTMLElement[] | null>(null);
  useEffect(() => {
    // O rodapé pode ficar fora do formulário (turma): aí o formulário é vizinho dele.
    const form = bar.current?.closest("[aria-busy]") ?? bar.current?.parentElement?.querySelector("form[aria-busy]");
    if (!form) return;
    if (form.getAttribute("aria-busy") === "true") before.current ??= alertsIn(form);
    else if (before.current) {
      const known = before.current;
      before.current = null;
      revealError(form, known);
    }
  });
  return (
    <div ref={bar} className="sticky bottom-14 z-20 -mx-4 flex flex-wrap items-center justify-end gap-3 border-t bg-background px-4 py-3 md:bottom-0">
      {children}
    </div>
  );
}
