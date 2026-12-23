import type { ReactNode } from "react";
import { FilterMenu, type FilterSection, type QuickFilter } from "./FilterMenu";
import { buildChips, FilterChips } from "./FilterChips";
import { PeriodFilter } from "./PeriodFilter";
import { SearchBox } from "@/components/ui/search-box";
import { useTranslation } from "react-i18next";
import { QueryPage } from "./QueryPage";
import { useBelowSm } from "./useBelowSm";

type Base<T> = Parameters<typeof QueryPage<T>>[0];

type Get = (k: string) => string;
type Set = (k: string, v: string) => void;

type Props<T> = Omit<Base<T>, "filters" | "belowBar" | "listLayout" | "canvasStates" | "canvasPagination" | "tableCard" | "cardsBelow"> & {
  /** Filtros de escolha múltipla do botão "Filtros"; a função recebe o endereço (ex.: o nível depende da modalidade). */
  sections?: FilterSection[] | ((get: Get) => FilterSection[]);
  /** Liga o filtro de período (`from` e `to`) dentro de "Filtros" (D9: cada lista diz a data que ele filtra). */
  period?: boolean;
  /** Filtro rápido (antes as abas): seção de escolha única de "Filtros", com a contagem de cada opção. Recebe o endereço e os totais da consulta. */
  quick?: (p: { get: Get; set: Set; counts?: Record<string, number>; total?: number }) => QuickFilter;
  /** Ação principal da tela (ex.: "Nova matrícula"): fica na linha da busca, à direita; nunca no cabeçalho. */
  primaryAction?: ReactNode;
  /** Botão "Colunas" do modelo, na linha da busca (a tela informa as colunas opcionais). */
  columnsMenu?: ReactNode;
  /** No celular a busca sai da barra e vai para dentro de "Filtros" (a tela diz o texto de ajuda em `searchPlaceholder`). */
  searchInSheet?: boolean;
  /** Relógio do período (o teste o fixa). */
  now?: () => Date;
};

/**
 * Modelo de Lista (RNF-51): título sozinho em cima; numa linha só, busca à esquerda e Colunas, Filtros e a ação principal à direita;
 * etiquetas dos filtros ligados abaixo; totais acima da tabela; tabela em cartão com linha inteira clicável e ações em "⋯" (RowMenu);
 * rodapé fixo com a paginação única; barra de seleção só com linha marcada. A tela informa colunas, filtros, filtro rápido, ação principal,
 * totais e ações da linha. Os quatro estados e a consulta no endereço vêm da `QueryPage`.
 */
export function ListPage<T>({ sections = [], period, quick, primaryAction, columnsMenu, now, searchInSheet, filterKeys = [], ...rest }: Props<T>) {
  const { t } = useTranslation();
  const narrow = useBelowSm();
  const inSheet = Boolean(searchInSheet) && narrow;
  const keys = [...filterKeys, ...(period ? ["from", "to"] : [])];
  const resolve = (p: { get: Get; set: Set; counts?: Record<string, number>; total?: number }) => ({
    list: typeof sections === "function" ? sections(p.get) : sections,
    quick: quick?.(p),
  });
  return (
    <QueryPage<T>
      {...rest}
      search={inSheet ? false : rest.search}
      listLayout
      canvasStates
      cardsBelow="sm"
      filterKeys={keys}
      filters={(p) => {
        const { list, quick: q } = resolve(p);
        const periodActive = (period && (p.get("from") || p.get("to"))) || (inSheet && p.get("q")) ? 1 : 0;
        return (
          <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:ml-auto sm:w-auto">
            {columnsMenu}
            {(list.length > 0 || period || inSheet || q) && (
              <FilterMenu
                sections={list}
                quick={q}
                get={p.get}
                set={p.set}
                clear={p.clear}
                extraActive={periodActive}
                extra={
                  <>
                    {inSheet && (
                      <SearchBox aria-label={t("query.search")} placeholder={rest.searchPlaceholder ?? t("query.search")} value={p.get("q")} onChange={(v) => p.set("q", v)} />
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
            {primaryAction && <div className="flex items-center gap-2 [&>*]:h-10! [&>*]:min-h-10!">{primaryAction}</div>}
          </div>
        );
      }}
      belowBar={(p) => {
        const { list, quick: q } = resolve(p);
        const chips = buildChips({ sections: list, quick: q, period, get: p.get, set: p.set, t });
        if (inSheet && p.get("q")) chips.push({ id: "q", text: `${t("query.search")}: ${p.get("q")}`, onRemove: () => p.set("q", "") });
        return <FilterChips chips={chips} onClear={p.clear} />;
      }}
    />
  );
}
