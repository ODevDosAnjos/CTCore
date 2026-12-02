import { MoreHorizontal } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { Popover } from "@/components/ui/popover";
import { ComingSoon } from "@/components/ui/coming-soon";

/** `danger`: a ação destrutiva, em vermelho e sempre por último. */
export type RowAction = { key: string; label: string; onSelect: () => void; danger?: boolean; /** Função de sprint futura: aparece com "Em breve" e não responde ao clique. */ soon?: boolean };

const ITEM = "flex min-h-11 items-center rounded-sm px-3 text-left text-sm hover:bg-surface-soft focus-visible:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

// O Popover leva o foco ao bloco ao abrir; no próximo ciclo o menu o passa para a primeira ação (setas e Enter funcionam daí).
const focusFirst = (el: HTMLElement | null) => {
  if (el) setTimeout(() => el.querySelector<HTMLElement>("[role=menuitem]")?.focus(), 0);
};

/**
 * Ações da linha (RNF-51, RNF-59): com mais de uma, ficam no menu "⋯" (a destrutiva por último); com uma só, ela fica visível.
 * Abre por clique, toque ou teclado (Enter, setas e Esc). Nenhuma ação depende de passar o mouse.
 */
export function RowMenu({ actions, label, always }: { actions: RowAction[]; /** Nome do menu para leitor de tela (ex.: "Ações de Ana"). */ label: string; /** Mesmo com uma ação só, ela fica no menu "⋯" (Unidades e Modalidades). */ always?: boolean }) {
  const { t } = useTranslation();
  if (actions.length === 0) return null;
  const ordered = [...actions.filter((a) => !a.danger), ...actions.filter((a) => a.danger)];
  if (ordered.length === 1 && !always) {
    const a = ordered[0];
    return (
      <button type="button" onClick={a.onSelect} className={cn(ITEM, "font-medium", a.danger && "text-danger-foreground")}>
        {a.label}
      </button>
    );
  }
  const move = (e: React.KeyboardEvent<HTMLElement>) => {
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") items[(i + 1) % items.length]?.focus();
    else if (e.key === "ArrowUp") items[(i - 1 + items.length) % items.length]?.focus();
    else return;
    e.preventDefault();
  };
  return (
    <Popover
      label={label}
      trigger={(props) => (
        <button type="button" aria-label={label} title={t("query.rowActions")} {...props} className="inline-flex size-11 items-center justify-center rounded-md hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <MoreHorizontal aria-hidden="true" className="size-5" />
        </button>
      )}
    >
      {(close) => (
        <div role="menu" aria-label={label} onKeyDown={move} ref={focusFirst} className="flex flex-col">
          {ordered.map((a) =>
            a.soon ? (
              <ComingSoon key={a.key} variant="menuitem" label={a.label} />
            ) : (
              <button
                key={a.key}
                type="button"
                role="menuitem"
                onClick={() => {
                  close();
                  a.onSelect();
                }}
                className={cn(ITEM, a.danger && "text-danger-foreground")}
              >
                {a.label}
              </button>
            ),
          )}
        </div>
      )}
    </Popover>
  );
}
