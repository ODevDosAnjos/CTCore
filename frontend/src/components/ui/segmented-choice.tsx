import { useId } from "react";
import { cn } from "@/lib/utils";

/** Alternador de 2 ou 3 opções (ex.: Manter | Cancelar), feito de botões de opção nativos. `soft`: fundo suave sem borda e opções mais baixas (filtro no topo da agenda do portal). */
export function SegmentedChoice({ label, options, value, onChange, variant = "default", className }: { label: string; options: { value: string; label: string }[]; value: string; onChange: (value: string) => void; variant?: "default" | "soft"; className?: string }) {
  const name = useId();
  const soft = variant === "soft";
  return (
    <div role="radiogroup" aria-label={label} className={cn("inline-flex rounded-md border border-input bg-card p-0.5", soft && "gap-0.5 rounded-lg border-0 bg-surface-soft p-[3px]", className)}>
      {options.map((o) => (
        <label
          key={o.value}
          className={cn(
            "flex min-h-11 cursor-pointer items-center justify-center rounded-sm px-4 text-sm font-medium has-[:checked]:bg-brand has-[:checked]:text-brand-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
            soft && "min-h-8 rounded-md px-3",
          )}
        >
          <input type="radio" name={name} className="sr-only" checked={value === o.value} onChange={() => onChange(o.value)} />
          {o.label}
        </label>
      ))}
    </div>
  );
}
