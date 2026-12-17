import { useEffect, useRef, useState, type RefObject } from "react";

// Menu suspenso simples (D9): fecha com Esc (devolvendo o foco ao botão) e com clique fora.
// `panel`: painel em camada própria (portal) de quem chama, que também conta como "dentro".
export function usePopover(panel?: RefObject<HTMLElement | null>) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    const outside = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!root.current?.contains(t) && !panel?.current?.contains(t)) setOpen(false);
    };
    document.addEventListener("keydown", key);
    document.addEventListener("mousedown", outside);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("mousedown", outside);
    };
  }, [open, panel]);
  return { open, setOpen, root, button };
}
