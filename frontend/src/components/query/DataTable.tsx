import type { ReactNode } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";

/** `align`: alinhamento do cabeçalho e das células (R8: dinheiro à direita, contagem no centro); `numeric` vale `end`. */
/** `hideLabel`: o título da coluna só para leitor de tela (ex.: a coluna do menu "..." da linha). */
/** `header`: conteúdo do título da coluna além do texto (ex.: um aviso); `label` continua sendo o nome dela. */
export type Column<T> = { key: string; label: string; header?: ReactNode; sortable?: boolean; numeric?: boolean; align?: "start" | "center" | "end"; hideLabel?: boolean; render: (row: T) => ReactNode };

// ordem: "nome" (crescente) ou "-nome" (decrescente). Só recebe a página atual.
// Com `selectable`, `selected` guarda as chaves marcadas (`rowKey`) e `onSelectionChange` recebe a nova lista.
const ALIGN = { start: "", center: "text-center", end: "text-right" } as const;
const alignOf = (c: { align?: "start" | "center" | "end"; numeric?: boolean }) => ALIGN[c.align ?? (c.numeric ? "end" : "start")];

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  order,
  onOrder,
  selectable,
  selected = [],
  onSelectionChange,
  onRowClick,
  rowClassName,
  list,
  stickyFirst,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  order: string;
  onOrder: (order: string) => void;
  selectable?: boolean;
  selected?: string[];
  onSelectionChange?: (keys: string[]) => void;
  /** Clique na linha (fora de links e botões); o teclado usa o link da própria linha. */
  onRowClick?: (row: T) => void;
  /** Classe extra da linha (ex.: esmaecer o que está desativado). */
  rowClassName?: (row: T) => string | undefined;
  /** Modelo de Lista (RNF-51): cabeçalho em capitalização normal. */
  list?: boolean;
  /** Primeira coluna fixa ao rolar na horizontal, células sem quebra de linha; as da primeira coluna são o título da linha (ex.: quadro transposto, RF-ORG-10). */
  stickyFirst?: boolean;
}) {
  const { t } = useTranslation();
  const sticky = (i: number) => stickyFirst && i === 0;
  const desc = order.startsWith("-");
  const sortKey = order.replace(/^-/, "");
  const keys = rows.map(rowKey);
  const all = keys.length > 0 && keys.every((k) => selected.includes(k));
  const toggle = (k: string) => onSelectionChange?.(selected.includes(k) ? selected.filter((s) => s !== k) : [...selected, k]);
  // No modelo de Lista a rolagem é do cartão (os dois eixos), para o cabeçalho e a linha de totais ficarem fixos (sticky) dentro dele.
  return (
    <div className={list ? undefined : "overflow-x-auto"}>
      <table className={cn("w-full text-left text-sm", stickyFirst && "whitespace-nowrap")}>
        <thead className={cn("bg-surface-soft text-muted-foreground", list ? "sticky top-0 z-10 text-sm" : "text-xs uppercase")}>
          <tr>
            {selectable && (
              <th scope="col" className="w-10 px-3 py-2">
                <Checkbox
                  aria-label={t("ui.selectAll")}
                  checked={all}
                  onChange={() => onSelectionChange?.(all ? selected.filter((s) => !keys.includes(s)) : [...new Set([...selected, ...keys])])}
                />
              </th>
            )}
            {columns.map((c, i) => (
              <th
                key={c.key}
                scope="col"
                className={cn("px-3 py-2", alignOf(c), sticky(i) && "sticky left-0 z-[1] bg-surface-soft")}
                aria-sort={c.key === sortKey ? (desc ? "descending" : "ascending") : undefined}
              >
                {c.sortable ? (
                  <button
                    type="button"
                    className={cn("min-h-11 min-w-11 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", !list && "uppercase")}
                    aria-label={t("query.sortBy", { column: c.label })}
                    onClick={() => onOrder(c.key === sortKey && !desc ? `-${c.key}` : c.key)}
                  >
                    {c.label}
                    {c.key === sortKey && (desc ? <ArrowDown aria-hidden="true" /> : <ArrowUp aria-hidden="true" />)}
                  </button>
                ) : c.hideLabel ? (
                  <span className="sr-only">{c.label}</span>
                ) : (
                  (c.header ?? c.label)
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={rowKey(r)}
              className={cn("h-[52px] border-t border-divider hover:bg-surface-soft", onRowClick && "cursor-pointer", stickyFirst && "group", rowClassName?.(r))}
              data-clickable={onRowClick ? "" : undefined}
              onClick={onRowClick && ((e) => !(e.target as HTMLElement).closest("a,button,input") && onRowClick(r))}
            >
              {selectable && (
                <td className="px-3">
                  <Checkbox aria-label={t("ui.selectRow")} checked={selected.includes(rowKey(r))} onChange={() => toggle(rowKey(r))} />
                </td>
              )}
              {columns.map((c, i) =>
                sticky(i) ? (
                  <th key={c.key} scope="row" className="sticky left-0 z-[1] bg-card px-3 py-2 font-medium group-hover:bg-surface-soft">
                    {c.render(r)}
                  </th>
                ) : (
                  <td key={c.key} className={cn("px-3 py-2", alignOf(c), (c.numeric || c.align === "end" || c.align === "center") && "tabular-nums")}>
                    {c.render(r)}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Esqueleto da tabela no carregando (canvas): cabeçalho das colunas e linhas de barras; só leitor de tela lê o texto. */
export function TableSkeleton<T>({ columns, rows = 8 }: { columns: Column<T>[]; rows?: number }) {
  const { t } = useTranslation();
  return (
    <div role="status" className="overflow-x-auto">
      <span className="sr-only">{t("states.loadingCard")}</span>
      <table aria-hidden="true" className="w-full text-left text-sm">
        <thead className="bg-surface-soft text-xs uppercase text-muted-foreground">
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={cn("px-3 py-2", alignOf(c))}>
                {c.hideLabel ? null : c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rows }, (_, i) => (
            <tr key={i} className="h-[52px] border-t border-divider">
              {columns.map((c, j) => (
                <td key={c.key} className="px-3 py-2">
                  {j === 0 ? (
                    <div className="flex items-center gap-3">
                      <Skeleton className="size-9 shrink-0 rounded-full" />
                      <div className="flex flex-1 flex-col gap-1">
                        <Skeleton className="h-3 w-32" />
                        <Skeleton className="h-3 w-20" />
                      </div>
                    </div>
                  ) : (
                    <Skeleton className="h-3 w-20" />
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
