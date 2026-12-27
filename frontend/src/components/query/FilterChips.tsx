import type { TFunction } from "i18next";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { formatDate } from "@/lib/format";
import { csv, type FilterSection, type QuickFilter } from "./FilterMenu";

export type Chip = { id: string; text: string; onRemove: () => void };

/** Etiquetas dos filtros ligados (R3): uma por valor, com o nome do filtro e o valor; tirar uma não mexe nas outras. */
export function buildChips({
  sections,
  quick,
  period,
  get,
  set,
  t,
}: {
  sections: FilterSection[];
  quick?: QuickFilter;
  period?: boolean;
  get: (k: string) => string;
  set: (k: string, v: string) => void;
  t: TFunction;
}): Chip[] {
  const chips: Chip[] = [];
  const q = quick?.options.find((o) => o.id === quick.value);
  if (quick && quick.value && quick.value !== quick.defaultId && quick.value !== quick.allId && q) chips.push({ id: "quick", text: `${quick.label}: ${q.name}`, onRemove: quick.onClear });
  for (const s of sections) {
    const now = csv(get(s.key));
    for (const id of now) {
      const name = s.options.find((o) => o.id === id)?.name;
      if (name) chips.push({ id: `${s.key}:${id}`, text: `${s.label}: ${name}`, onRemove: () => set(s.key, now.filter((x) => x !== id).join(",")) });
    }
  }
  const [from, to] = [get("from"), get("to")];
  if (period && (from || to)) {
    const range = from && to ? `${formatDate(from)} – ${formatDate(to)}` : formatDate(from || to);
    chips.push({
      id: "period",
      text: `${t("query.period")}: ${range}`,
      onRemove: () => {
        set("from", "");
        set("to", "");
      },
    });
  }
  return chips;
}

/** Linha de etiquetas abaixo da barra: um clique tira só aquele filtro; "Limpar" tira todos. */
export function FilterChips({ chips, onClear }: { chips: Chip[]; onClear: () => void }) {
  const { t } = useTranslation();
  if (chips.length === 0) return null;
  return (
    <ul aria-label={t("query.activeFilters")} className="flex flex-wrap items-center gap-2">
      {chips.map((c) => (
        <li key={c.id}>
          <button
            type="button"
            aria-label={t("query.removeFilter", { name: c.text })}
            onClick={c.onRemove}
            className="relative inline-flex h-8 items-center gap-1.5 rounded-full border border-input bg-card px-3 text-sm after:absolute after:left-0 after:top-1/2 after:h-11 after:w-full after:-translate-y-1/2 hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {c.text}
            <X aria-hidden="true" className="size-3.5" />
          </button>
        </li>
      ))}
      <li>
        <button type="button" onClick={onClear} className="inline-flex min-h-11 items-center px-1 text-sm underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {t("query.clearShort")}
        </button>
      </li>
    </ul>
  );
}
