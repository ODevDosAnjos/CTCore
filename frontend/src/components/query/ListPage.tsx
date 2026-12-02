import type { ReactNode } from "react";
import { FilterMenu, type FilterSection } from "./FilterMenu";
import { PeriodFilter } from "./PeriodFilter";
import { SearchBox } from "@/components/ui/search-box";
import { useTranslation } from "react-i18next";
import { QueryPage } from "./QueryPage";
import { useBelowSm } from "./useBelowSm";

type Base<T> = Parameters<typeof QueryPage<T>>[0];

type Props<T> = Omit<
  Base<T>,
  | "filters"
  | "listLayout"
  | "canvasStates"
  | "canvasPagination"
  | "tableCard"
  | "cardsBelow"
> & {
  /** Filtros de escolha múltipla do botão "Filtros"; a função recebe o endereço (ex.: o nível depende da modalidade). */
  sections?:
    FilterSection[] | ((get: (k: string) => string) => FilterSection[]);
  /** Liga o filtro de período (`from` e `to`) dentro de "Filtros" (D9: cada lista diz a data que ele filtra). */
  period?: boolean;
  /** Abas rápidas com contagem, acima da barra de busca. */
  tabs?: (p: {
    get: (k: string) => string;
    set: (k: string, v: string) => void;
    counts?: Record<string, number>;
    total?: number;
  }) => ReactNode;
  /** Botão "Colunas" do modelo, no fim da barra (a tela informa as colunas opcionais). */
  columnsMenu?: ReactNode;
  /** No celular a busca sai da barra e vai para dentro de "Filtros" (a tela diz o texto de ajuda em `searchPlaceholder`). */
  searchInSheet?: boolean;
  /** Relógio do período (o teste o fixa). */
  now?: () => Date;
};

/**
 * Modelo de Lista (RNF-51): cabeçalho com título e ação principal, busca, "Filtros" (escolha múltipla e período), "Colunas", abas rápidas,
 * tabela em cartão com contraste, linha inteira clicável, ações em "⋯" (RowMenu), rodapé fixo com a paginação única e barra de seleção.
 * A tela só informa colunas, filtros, abas, ação principal e ações da linha. Os quatro estados e a consulta no endereço vêm da `QueryPage`.
 */
export function ListPage<T>({
  sections = [],
  period,
  tabs,
  columnsMenu,
  now,
  searchInSheet,
  filterKeys = [],
  ...rest
}: Props<T>) {
  const { t } = useTranslation();
  const narrow = useBelowSm();
  const inSheet = Boolean(searchInSheet) && narrow;
  const keys = [...filterKeys, ...(period ? ["from", "to"] : [])];
  return (
    <QueryPage<T>
      {...rest}
      search={inSheet ? false : rest.search}
      listLayout
      canvasStates
      cardsBelow="sm"
      filterKeys={keys}
      filters={(p) => {
        const list =
          typeof sections === "function" ? sections(p.get) : sections;
        const periodActive =
          (period && (p.get("from") || p.get("to"))) || (inSheet && p.get("q"))
            ? 1
            : 0;
        return (
          <>
            {tabs?.({
              get: p.get,
              set: p.set,
              counts: p.counts,
              total: p.total,
            })}
            {(list.length > 0 || period || inSheet) && (
              <FilterMenu
                sections={list}
                get={p.get}
                set={p.set}
                clear={p.clear}
                extraActive={periodActive}
                extra={
                  <>
                    {inSheet && (
                      <SearchBox
                        aria-label={t("query.search")}
                        placeholder={
                          rest.searchPlaceholder ?? t("query.search")
                        }
                        value={p.get("q")}
                        onChange={(v) => p.set("q", v)}
                      />
                    )}
                    {period && (
                      <PeriodFilter
                        from={p.get("from")}
                        to={p.get("to")}
                        now={now}
                        onChange={(from, to) => {
                          p.set("from", from);
                          p.set("to", to);
                        }}
                      />
                    )}
                  </>
                }
              />
            )}
            {columnsMenu && <div className="ml-auto">{columnsMenu}</div>}
          </>
        );
      }}
    />
  );
}
