import { useId } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

export type CompositionTone = "ok" | "warn" | "danger" | "info" | "muted";
export type CompositionSegment = { label: string; valueText: string; cents: number; tone: CompositionTone; help?: string };
export type TotalsCard = {
  id: string;
  label: string;
  value: string;
  /** Linha de apoio sob o valor (ex.: "12 cobranças"). */
  hint?: string;
  /** Texto de ajuda sob o cartão (ex.: o que entra em "Outras"). */
  help?: string;
  /** Com `onClick` o cartão é um atalho de filtro (botão com `aria-pressed`). */
  onClick?: () => void;
  active?: boolean;
  /** Barra de composição com legenda; só no cartão que a pede. */
  composition?: CompositionSegment[];
};

const TONE: Record<CompositionTone, string> = { ok: "bg-ok-foreground", warn: "bg-warn-foreground", danger: "bg-danger-foreground", info: "bg-info-foreground", muted: "bg-muted-foreground" };

function Bar({ segments }: { segments: CompositionSegment[] }) {
  const total = segments.reduce((sum, s) => sum + s.cents, 0);
  const shown = segments.filter((s) => s.cents > 0);
  return (
    <div className="flex flex-col gap-2">
      <div aria-hidden className="flex h-2 w-full overflow-hidden rounded-full bg-muted">
        {total > 0 && shown.map((s) => <span key={s.label} className={cn("h-full", TONE[s.tone])} style={{ width: `${(s.cents / total) * 100}%` }} />)}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {segments.map((s) => (
          <li key={s.label} className="flex items-center gap-1.5">
            <span aria-hidden className={cn("size-2 rounded-full", TONE[s.tone])} />
            <span>{s.label}</span>
            <span className="tabular-nums text-foreground">{s.valueText}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Body({ card, helpId }: { card: TotalsCard; helpId?: string }) {
  return (
    <>
      <span className="text-xs text-muted-foreground">{card.label}</span>
      <span className="text-2xl font-semibold tabular-nums">{card.value}</span>
      {card.hint && <span className="text-xs text-muted-foreground">{card.hint}</span>}
      {card.composition && <Bar segments={card.composition} />}
      {card.help && (
        <span id={helpId} className="text-xs text-muted-foreground">
          {card.help}
        </span>
      )}
    </>
  );
}
const BOX = "flex min-w-0 flex-col gap-1 rounded-card border bg-card p-4 text-left";


/** Faixa de totais em cartões largos (variante de `ListSummary`): cada cartão com `onClick` é um atalho de filtro marcado por `aria-pressed`. */
export function TotalsCards({ cards, label }: { cards: TotalsCard[]; label?: string }) {
  const { t } = useTranslation();
  const base = useId();
  return (
    <div role="group" aria-label={label ?? t("query.summaryLabel")} className="grid grid-cols-1 gap-3 md:grid-cols-[repeat(auto-fit,minmax(14rem,1fr))]">
      {cards.map((c) => {
        const helpId = c.help ? `${base}-${c.id}` : undefined;
        if (!c.onClick) return <div key={c.id} className={cn(BOX, c.composition && "md:col-span-2")}><Body card={c} helpId={helpId} /></div>;
        return (
          <button
            key={c.id}
            type="button"
            aria-pressed={!!c.active}
            aria-describedby={helpId}
            onClick={c.onClick}
            className={cn(BOX, "min-h-11 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", c.active && "border-primary bg-accent ring-1 ring-primary")}
          >
            <Body card={c} helpId={helpId} />
          </button>
        );
      })}
    </div>
  );
}
