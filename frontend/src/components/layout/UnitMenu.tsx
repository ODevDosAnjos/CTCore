import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Building2, ChevronsUpDown } from "lucide-react";
import { useTranslation } from "react-i18next";
import { initials } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { RadioCard } from "@/components/ui/radio-card";
import { cn } from "@/lib/utils";
import { usePopover } from "./usePopover";

export const ALL_UNITS = "all";
export interface UnitOption {
  id: string;
  name: string;
  /** Foto de capa (URL assinada temporária); sem ela, o ícone de prédio. */
  coverUrl?: string | null;
}
export interface UnitMenuProps {
  status: "loading" | "ready" | "forbidden" | "error";
  units: UnitOption[];
  /** Abrangência "Todas as unidades" (só consulta). */
  allUnits: boolean;
  selected: string | null;
  onSelect: (value: string) => void;
  onRetry: () => void;
  /** Fica no alto do menu lateral. "side": menu aberto (foto, nome e a lista embaixo); "rail": menu recolhido (só a foto, lista ao lado); "mobile": menu em tela cheia (folha de baixo). */
  variant?: "side" | "rail" | "mobile";
  /** O bloco é a marca da moldura (issue 954): sem foto, as iniciais da unidade no lugar do ícone. */
  brand?: boolean;
}

const trigger = "flex min-h-12 w-full min-w-0 items-center gap-3 rounded-md px-3 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const live = "hover:bg-sidebar-accent";

// Foto da unidade (capa) ou ícone de prédio (na marca, as iniciais); decorativa, o nome já está ao lado ou no nome acessível.
function Photo({ coverUrl, initialsOf }: { coverUrl?: string | null; initialsOf?: string }) {
  if (coverUrl) return <img src={coverUrl} alt="" className="size-8 shrink-0 rounded-md object-cover" />;
  if (initialsOf) {
    return <span aria-hidden="true" data-initials={initials(initialsOf).slice(0, 2)} className="inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-brand font-heading text-base font-semibold text-brand-foreground before:content-[attr(data-initials)]" />;
  }
  return (
    <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-md bg-sidebar-accent">
      <Building2 className="size-4" />
    </span>
  );
}

// Seletor de unidade do alto do menu lateral: uma unidade é só rótulo (nome e foto); duas ou mais abrem a lista (RF-ORG-05).
// O servidor decide cada acesso.
export function UnitMenu({ status, units, allUnits, selected, onSelect, onRetry, variant = "side", brand = false }: UnitMenuProps) {
  const { t } = useTranslation();
  const { open, setOpen, root, button } = usePopover();
  const [sheet, setSheet] = useState(false);
  const rail = variant === "rail";
  if (status === "loading") return <span role="status" className="sr-only">{t("unitScope.loading")}</span>;
  if (status === "error") {
    return (
      <div className={cn("flex min-w-0 items-center gap-2 text-sm", rail ? "flex-col" : "px-1")}>
        <span role="alert" className={cn("min-w-0", rail ? "sr-only" : "truncate")}>{t("unitScope.error")}</span>
        <Button variant="secondary" size="sm" className="shrink-0" onClick={onRetry}>{t("states.retry")}</Button>
      </div>
    );
  }
  if (status === "forbidden" || units.length === 0) return null;
  const options: UnitOption[] = [...(allUnits ? [{ id: ALL_UNITS, name: t("unitScope.all") }] : []), ...units];
  const current = options.find((o) => o.id === selected) ?? options[0];
  const label = `${t("unitScope.label")}: ${current.name}`;
  const body = (
    <>
      <Photo coverUrl={current.coverUrl} initialsOf={brand ? current.name : undefined} />
      {!rail && <span className="min-w-0 flex-1 truncate font-medium">{current.name}</span>}
    </>
  );
  const box = cn(trigger, rail && "justify-center px-0");
  if (options.length < 2) return <div role="group" aria-label={label} title={rail ? current.name : undefined} className={box}>{body}</div>;
  const chevron = !rail && <ChevronsUpDown aria-hidden="true" className="size-4 shrink-0 opacity-70" />;
  const note = (id: string) => (id === ALL_UNITS ? t(variant === "mobile" ? "unitScope.readOnlyCoordinator" : "unitScope.readOnly") : undefined);

  if (variant === "mobile") {
    return (
      <Dialog.Root open={sheet} onOpenChange={setSheet}>
        <Dialog.Trigger className={cn(box, live)} aria-label={label}>
          {body}
          {chevron}
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-foreground/40 duration-200 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
          <Dialog.Content
            aria-describedby={undefined}
            className="fixed inset-x-0 bottom-0 z-50 flex max-h-[85vh] flex-col gap-3 overflow-y-auto rounded-t-window bg-background p-4 shadow-window duration-200 data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom"
          >
            <Dialog.Title className="text-lg font-semibold">{t("unitScope.sheetTitle")}</Dialog.Title>
            <div role="radiogroup" aria-label={t("unitScope.sheetTitle")} className="flex flex-col gap-2">
              {options.map((o) => (
                <RadioCard
                  key={o.id}
                  name="unit-sheet"
                  label={o.name}
                  description={note(o.id)}
                  checked={o.id === current.id}
                  onChange={() => {
                    onSelect(o.id);
                    setSheet(false);
                  }}
                />
              ))}
            </div>
            <Dialog.Close asChild>
              <Button variant="secondary">{t("unitScope.close")}</Button>
            </Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    );
  }

  return (
    <div ref={root} className="relative min-w-0">
      <button ref={button} type="button" aria-expanded={open} aria-label={label} title={rail ? current.name : undefined} onClick={() => setOpen((o) => !o)} className={cn(box, live)}>
        {body}
        {chevron}
      </button>
      {open && (
        <ul
          aria-label={t("unitScope.label")}
          className={cn("absolute z-40 rounded-card border bg-popover p-1 text-popover-foreground shadow-menu", rail ? "left-full top-0 ml-2 w-64" : "inset-x-0 top-full mt-1")}
        >
          {options.map((o) => (
            <li key={o.id}>
              <button
                type="button"
                onClick={() => {
                  onSelect(o.id);
                  setOpen(false);
                  button.current?.focus();
                }}
                className="flex min-h-11 w-full flex-col items-start justify-center rounded-md px-3 text-left text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[current=true]:font-semibold"
                aria-current={o.id === current.id ? "true" : undefined}
              >
                {o.name}
                {note(o.id) && <span className="text-xs text-muted-foreground">{note(o.id)}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
