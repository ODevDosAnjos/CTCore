import { useRef, type ReactNode, type RefObject } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowLeft, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { RowMenu, type RowAction } from "@/components/query/RowMenu";

/** A ação visível do rodapé da gaveta (R7): uma só; as outras vão em `moreActions`. */
export type DrawerAction = { label: string; onClick: () => void; loading?: boolean; disabled?: boolean; ariaLabel?: string };

// Gaveta do canvas: 560 px à direita (tela cheia abaixo de 640 px), título em caixa alta, corpo que rola e rodapé fixo
// com uma ação visível e as outras no "⋯" (a destrutiva por último, em vermelho); os botões nunca quebram linha (R7).
// Mesmo comportamento da janela: foco preso, Esc fecha e o foco volta a quem abriu.
export function Drawer({
  open,
  onOpenChange,
  title,
  eyebrow,
  badge,
  lead,
  scrim,
  mobileTitle,
  subtitle,
  children,
  action,
  moreActions,
  returnFocusRef,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Linha pequena acima do título (ex.: "Turma"). */
  eyebrow?: ReactNode;
  /** Selo ao lado do título. */
  badge?: ReactNode;
  /** "canvas": fundo mais claro, como no canvas de Professores. */
  scrim?: "canvas";
  /** Celular: barra com seta de voltar e este título; o título grande vira só texto para leitor de tela. */
  mobileTitle?: string;
  /** Avatar antes do título (painel de pessoa). */
  lead?: ReactNode;
  /** Linhas abaixo do título, como o subtítulo e os selos de uma pessoa. */
  subtitle?: ReactNode;
  children: ReactNode;
  /** A ação visível do rodapé; sem ela (e sem `moreActions`) não há rodapé. */
  action?: DrawerAction;
  /** Demais ações, no "⋯" "Ações de <título>"; sem elas não há "⋯". */
  moreActions?: RowAction[];
  returnFocusRef?: RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation();
  const opener = useRef<HTMLElement | null>(null);
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={cn("fixed inset-0 z-40 duration-200 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0", scrim === "canvas" ? "bg-sidebar/30" : "bg-sidebar/70")} />
        <Dialog.Content
          aria-describedby={undefined}
          // Com o "⋯" aberto, o Esc fecha só o menu.
          onEscapeKeyDown={(e) => {
            if ((e.target as HTMLElement | null)?.closest?.('[role="menu"]')) e.preventDefault();
          }}
          onOpenAutoFocus={() => {
            opener.current = document.activeElement as HTMLElement | null;
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            (returnFocusRef?.current ?? opener.current)?.focus();
          }}
          className="fixed inset-y-0 right-0 z-50 flex h-full w-full duration-200 data-[state=open]:animate-in data-[state=open]:slide-in-from-right data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right max-w-full flex-col overflow-hidden border-l bg-card shadow-panel sm:w-[min(560px,100%)]"
        >
          {mobileTitle && (
            <div className="flex items-center gap-2 border-b border-divider px-4 py-3 sm:hidden">
              <Dialog.Close asChild>
                <Button variant="ghost" size="icon" aria-label={t("common.back")}>
                  <ArrowLeft aria-hidden="true" />
                </Button>
              </Dialog.Close>
              <span aria-hidden="true" className="font-heading text-xl font-semibold">{mobileTitle}</span>
            </div>
          )}
          <div className="flex items-start justify-between gap-2 border-b border-divider px-6 py-4">
            {lead}
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              {eyebrow && <span className="text-xs text-muted-foreground">{eyebrow}</span>}
              <div className="flex flex-wrap items-center gap-2">
                <Dialog.Title className={cn("break-words font-heading text-[28px] font-semibold uppercase leading-none", mobileTitle && "max-sm:sr-only")}>{title}</Dialog.Title>
                {badge}
              </div>
              {subtitle}
            </div>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" className={mobileTitle ? "max-sm:hidden" : undefined} aria-label={t("common.close")}>
                <X aria-hidden="true" />
              </Button>
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-6">{children}</div>
          {(action || !!moreActions?.length) && (
            <div className="flex flex-nowrap items-center justify-end gap-2 border-t border-divider bg-surface-soft px-6 py-4">
              {action && (
                <Button type="button" className="min-h-11 min-w-0" loading={action.loading} disabled={action.disabled} aria-label={action.ariaLabel} onClick={action.onClick}>
                  <span className="truncate">{action.label}</span>
                </Button>
              )}
              {!!moreActions?.length && <RowMenu always actions={moreActions} label={t("record.actionsOf", { name: title })} />}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
