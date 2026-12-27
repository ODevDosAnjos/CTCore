import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { usePopover } from "@/components/layout/usePopover";

type TriggerProps = {
  ref: RefObject<HTMLButtonElement | null>;
  onClick: () => void;
  "aria-expanded": boolean;
  "aria-haspopup": typeof dialog;
};

// Popover do canvas: bloco de 440 px ancorado ao botão, sem escurecer a tela (não modal).
// Fecha com Esc (foco volta ao botão), clique fora e ao navegar (children recebe `close`).
const dialog = "dialog";
const MODAL = '[role="dialog"]';

export function Popover({
  trigger,
  label,
  children,
  onOpenChange,
  sheet,
  portal,
}: {
  trigger: (props: TriggerProps) => ReactNode;
  /** Nome acessível do bloco. */
  label: string;
  /** `close` só fecha (ao navegar); `dismiss` fecha e devolve o foco ao botão (Voltar). */
  children: (close: () => void, dismiss: () => void) => ReactNode;
  onOpenChange?: (open: boolean) => void;
  /** Sem margem interna (o conteúdo traz a sua) e, abaixo de 640 px, em tela cheia. */
  sheet?: boolean;
  /** Painel numa camada própria sobre a página (fora de áreas com rolagem), em posição fixa a partir do botão: menu "⋯" das linhas (issue 954). */
  portal?: boolean;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [host, setHost] = useState<Element>();
  const { open, setOpen, root, button } = usePopover(panel);
  const was = useRef(false);
  useEffect(() => {
    if (was.current === open) return;
    was.current = open;
    onOpenChange?.(open);
  }, [open, onOpenChange]);
  // Modo portal: alinha à direita do botão, abaixo dele ou, se não couber, acima.
  useLayoutEffect(() => {
    if (!open || !portal || !button.current || !panel.current) return;
    const b = button.current.getBoundingClientRect();
    const el = panel.current;
    const h = el.offsetHeight;
    // Dentro de um diálogo com transform, o `fixed` conta a partir dele, não da janela.
    const base = el.offsetParent?.getBoundingClientRect();
    el.style.right = `${Math.max(8, (base?.right ?? window.innerWidth) - b.right)}px`;
    const below = b.bottom + 4;
    el.style.top = `${(below + h > window.innerHeight - 8 ? Math.max(8, b.top - 4 - h) : below) - (base?.top ?? 0)}px`;
  }, [open, portal, button, panel]);
  // Modo portal: a rolagem da página ou da tabela e o redimensionamento fecham o menu (a posição é fixa).
  useEffect(() => {
    if (!open || !portal) return;
    const shut = (e: Event) => {
      if (e.target instanceof Node && panel.current?.contains(e.target)) return;
      setOpen(false);
    };
    window.addEventListener("scroll", shut, true);
    window.addEventListener("resize", shut);
    return () => {
      window.removeEventListener("scroll", shut, true);
      window.removeEventListener("resize", shut);
    };
  }, [open, portal, panel, setOpen]);
  useEffect(() => {
    if (!open) return;
    // Folha em tela larga: a altura vai até o fim da janela, a partir do botão; o que passar rola dentro do painel (a página não cresce).
    if (sheet && button.current && panel.current && window.innerWidth >= 640) {
      panel.current.style.maxHeight = `${Math.max(240, window.innerHeight - button.current.getBoundingClientRect().bottom - 24)}px`;
    }
    panel.current?.focus();
  }, [open, sheet, button, panel]);
  const panelEl = open && (
    <div
      ref={panel}
      role="dialog"
      aria-label={label}
      style={portal ? { pointerEvents: "auto" } : undefined}
      tabIndex={-1}
      className={cn(
        "z-50 duration-200 animate-in fade-in-0 overflow-y-auto border bg-popover text-popover-foreground shadow-menu",
        portal
          ? "fixed min-w-48 max-w-[calc(100vw-1rem)] rounded-[14px] p-1"
          : "sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[min(440px,calc(100vw-2rem))] sm:rounded-[14px]",
        !portal &&
          (sheet
            ? "fixed inset-0 sm:bottom-auto sm:max-h-[calc(100vh-5rem)] sm:max-w-[calc(100vw-17rem)]"
            : "fixed inset-x-4 top-16 max-h-[calc(100vh-5rem)] rounded-[14px] p-4"),
      )}
    >
      {children(
        () => setOpen(false),
        () => {
          setOpen(false);
          button.current?.focus();
        },
      )}
    </div>
  );
  return (
    <div ref={root} className="relative">
      {trigger({ ref: button, onClick: () => { setHost(button.current?.closest(MODAL) ?? document.body); setOpen(!open); }, "aria-expanded": open, "aria-haspopup": dialog })}
      {/* Dentro de um diálogo modal a camada é dele, ou o foco preso o devolve ao botão. */}
      {panelEl && (portal ? createPortal(panelEl, host ?? document.body) : panelEl)}
    </div>
  );
}
