import { useState, type ReactNode } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/popover";

/** `count`: contagem ao lado da opção (some enquanto a primeira resposta não chega). */
export type FilterOption = { id: string; name: string; count?: number };
/** Um filtro de escolha múltipla: `key` é o parâmetro do endereço (`?key=a,b`). */
/** `single`: a rota aceita um valor só (escolher outro troca). `clears`: filtros que dependem deste e voltam a "todos" quando ele muda. */
export type FilterSection = {
  key: string;
  label: string;
  options: FilterOption[];
  disabled?: boolean;
  single?: boolean;
  clears?: string[];
};

/**
 * Filtro rápido (R2): escolha única com contagem, que vive em "Filtros" e antes eram as abas. `value` é a opção ligada ("" = nenhuma);
 * `onChange` liga uma opção; `onClear` desliga (a etiqueta e o segundo clique na opção ligada usam).
 */
export type QuickFilter = {
  label: string;
  options: FilterOption[];
  value: string;
  onChange: (id: string) => void;
  onClear: () => void;
  /** Opção que não conta como filtro ligado (ex.: "Todas"): sem etiqueta e fora da contagem de Filtros. */ defaultId?: string;
  /** Opção "Todos" de um filtro com padrão: também não vira etiqueta nem conta em Filtros (issue 954). */
  allId?: string;
  extra?: ReactNode;
};

const QUICK_KEY = "__quick";

export const csv = (v: string) => (v ? v.split(",").filter(Boolean) : []);

/**
 * Botão "Filtros" (RNF-51): cada filtro aceita vários valores, que vivem no endereço separados por vírgula.
 * Abre para baixo, na borda direita do botão (nunca sob o menu lateral), com rolagem própria; abaixo de 640 px ocupa a tela (folha).
 * As seções abrem e fecham (a primeira aberta; com até três, todas). `quick` vira a primeira seção; `extra` recebe o período.
 */
export function FilterMenu({
  sections,
  get,
  set,
  clear,
  extra,
  extraActive = 0,
  quick,
  compact,
}: {
  sections: FilterSection[];
  get: (k: string) => string;
  set: (k: string, v: string) => void;
  clear: () => void;
  extra?: ReactNode;
  extraActive?: number;
  quick?: QuickFilter;
  /** Barra de 36 px (Agenda); o padrão das listas é 40 px. */
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const all = [...(quick ? [QUICK_KEY] : []), ...sections.map((s) => s.key)];
  const [opened, setOpened] = useState<string[]>(
    all.length > 3 ? all.slice(0, 1) : all,
  );
  const flip = (k: string) =>
    setOpened((o) => (o.includes(k) ? o.filter((x) => x !== k) : [...o, k]));
  const active =
    sections.filter((s) => get(s.key)).length +
    extraActive +
    (quick?.value && quick.value !== quick.defaultId && quick.value !== quick.allId ? 1 : 0);
  const toggle = (s: FilterSection, id: string) => {
    const now = csv(get(s.key));
    const next = now.includes(id)
      ? now.filter((x) => x !== id)
      : s.single
        ? [id]
        : [...now, id];
    for (const k of s.clears ?? []) set(k, "");
    set(s.key, next.join(","));
  };
  const label =
    active > 0
      ? t("query.filtersCount", { count: active })
      : t("query.filters");
  const count = (n?: number) =>
    n !== undefined && (
      <span className="ml-auto tabular-nums text-muted-foreground"> {n}</span>
    );
  const section = (
    key: string,
    title: string,
    body: ReactNode,
    disabled?: boolean,
  ) => {
    const open = opened.includes(key);
    return (
      <fieldset
        key={key}
        disabled={disabled}
        className="flex flex-col border-t border-divider pt-1"
      >
        <legend className="sr-only">{title}</legend>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => flip(key)}
          className="flex min-h-11 w-full items-center justify-between text-sm font-medium text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {title}
          <ChevronDown
            aria-hidden="true"
            className={cn("size-4 transition-transform", open && "rotate-180")}
          />
        </button>
        {open && <div className="flex flex-col gap-1 pb-2">{body}</div>}
      </fieldset>
    );
  };
  const quickSection = quick
    ? section(
        QUICK_KEY,
        quick.label,
        <>
          {quick.options.map((o) => (
            <label
              key={o.id}
              className="flex min-h-11 items-center gap-2 text-sm"
            >
              <input
                type="radio"
                name="quick"
                className="size-5"
                checked={quick.value === o.id}
                onChange={() => quick.onChange(o.id)}
                onClick={() =>
                  quick.value === o.id &&
                  o.id !== "" &&
                  o.id !== quick.defaultId &&
                  quick.onClear()
                }
              />
              {o.name}
              {count(o.count)}
            </label>
          ))}
          {quick.extra}
        </>,
      )
    : null;
  return (
    <Popover
      label={t("query.filters")}
      sheet
      trigger={(props) => (
        <Button variant="secondary" className={compact ? "h-9 rounded-full" : "h-10 rounded-full"} {...props}>
          <SlidersHorizontal aria-hidden="true" />
          {label}
        </Button>
      )}
    >
      {(_close, dismiss) => (
        <div className="flex flex-col gap-2 p-4">
          <h2 className="text-lg font-semibold">{t("query.filters")}</h2>
          {extra}
          {quickSection}
          {sections.map((s) => {
            const chosen = csv(get(s.key));
            return section(
              s.key,
              s.label,
              s.options.map((o) => (
                <label
                  key={o.id}
                  className="flex min-h-11 items-center gap-2 text-sm"
                >
                  <input
                    type="checkbox"
                    className="size-5"
                    checked={chosen.includes(o.id)}
                    onChange={() => toggle(s, o.id)}
                  />
                  {o.name}
                  {count(o.count)}
                </label>
              )),
              s.disabled,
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
