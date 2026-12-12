import type { ReactNode } from "react";
import { SlidersHorizontal } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/popover";

export type FilterOption = { id: string; name: string };
/** Um filtro de escolha múltipla: `key` é o parâmetro do endereço (`?key=a,b`). */
/** `single`: a rota aceita um valor só (escolher outro troca). `clears`: filtros que dependem deste e voltam a "todos" quando ele muda. */
export type FilterSection = { key: string; label: string; options: FilterOption[]; disabled?: boolean; single?: boolean; clears?: string[] };

export const csv = (v: string) => (v ? v.split(",").filter(Boolean) : []);

/**
 * Botão "Filtros" (RNF-51): cada filtro aceita vários valores, que vivem no endereço separados por vírgula.
 * Abaixo de 640 px o bloco ocupa a tela (folha). `extra` recebe o período; `extraActive` conta o período como filtro ativo.
 */
export function FilterMenu({
  sections,
  get,
  set,
  clear,
  extra,
  extraActive = 0,
}: {
  sections: FilterSection[];
  get: (k: string) => string;
  set: (k: string, v: string) => void;
  clear: () => void;
  extra?: ReactNode;
  extraActive?: number;
}) {
  const { t } = useTranslation();
  const active = sections.filter((s) => get(s.key)).length + extraActive;
  const toggle = (s: FilterSection, id: string) => {
    const now = csv(get(s.key));
    const next = now.includes(id) ? now.filter((x) => x !== id) : s.single ? [id] : [...now, id];
    for (const k of s.clears ?? []) set(k, "");
    set(s.key, next.join(","));
  };
  const label = active > 0 ? t("query.filtersCount", { count: active }) : t("query.filters");
  return (
    <Popover
      label={t("query.filters")}
      sheet
      trigger={(props) => (
        <Button variant="secondary" className="h-9 rounded-full" {...props}>
          <SlidersHorizontal aria-hidden="true" />
          {label}
        </Button>
      )}
    >
      {(_close, dismiss) => (
        <div className="flex flex-col gap-4 p-4">
          <h2 className="text-lg font-semibold">{t("query.filters")}</h2>
          {extra}
          {sections.map((s) => {
            const chosen = csv(get(s.key));
            return (
              <fieldset key={s.key} disabled={s.disabled} className="flex flex-col gap-1">
                <legend className="mb-1 text-sm font-medium text-muted-foreground">{s.label}</legend>
                {s.options.map((o) => (
                  <label key={o.id} className="flex min-h-11 items-center gap-2 text-sm">
                    <input type="checkbox" className="size-5" checked={chosen.includes(o.id)} onChange={() => toggle(s, o.id)} />
                    {o.name}
                  </label>
                ))}
              </fieldset>
            );
          })}
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" className="min-h-11" onClick={clear}>
              {t("query.clear")}
            </Button>
            <Button className="min-h-11" onClick={dismiss}>
              {t("query.done")}
            </Button>
          </div>
        </div>
      )}
    </Popover>
  );
}
