import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useScopedQuery } from "@/lib/useApiQuery";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { SearchBox } from "@/components/ui/search-box";
import { DataTable, TableSkeleton, type Column } from "./DataTable";
import { CanvasPagination, DEFAULT_PAGE_SIZE, PAGE_SIZES, Pagination } from "./Pagination";
import { ListFooter } from "./ListFooter";
import { SelectionBar } from "./SelectionBar";
import { useQueryParams } from "./useQueryParams";
import { useBelowSm } from "./useBelowSm";
import { cn } from "@/lib/utils";

export type Query = { q: string; pagina: number; ordem: string; filtros: Record<string, string>; tamanho: number };
// `counts` são totais auxiliares da tela (ex.: filtros rápidos), vindos do mesmo pedido.
type Texts = { emptyTitle?: string; emptyText?: string; noResultTitle?: string; noResultText?: string };
export type Page<T> = { rows: T[]; total: number; counts?: Record<string, number> };

// Consulta: busca, filtros, ordenação, página e tamanho vivem no endereço (RNF-27). Nunca pede mais que uma página.
// A tela mapeia Query para o contrato da rota (`tamanho` vira `size`, sempre 25, 50 ou 100); erro com status 403 vira "sem permissão".
export function QueryPage<T>({
  cacheKey,
  columns,
  fetchPage,
  rowKey,
  filterKeys = [],
  filters,
  emptyAction,
  texts,
  cards,
  cardsBelow = "md",
  footer,
  search = true,
  searchPlaceholder,
  canvasPagination,
  pagerOnlyIfNeeded,
  canvasStates,
  tableCard,
  header,
  defaultFilters = {},
  tabKeys = [],
  onRowClick,
  rowClassName,
  errorTitle,
  errorText,
  errorSecondary,
  listLayout,
  selectable,
  selected: selectedProp,
  onSelectionChange,
  selectionBar,
  summary,
  keepSummary,
  belowBar,
}: {
  /** Modelo de Lista (RNF-51, `ListPage`): tabela em cartão que rola por dentro e rodapé fixo com a paginação única. */
  listLayout?: boolean;
  /** Caixas de seleção (a do cabeçalho marca a página) e a barra de seleção, que só existe com linha marcada. */
  selectable?: boolean;
  /** Seleção controlada pela tela (chaves de `rowKey`); sem ela a seleção é interna. */
  selected?: string[];
  /** `pageRows`: as linhas da página, para a tela guardar quem foi marcado. */
  onSelectionChange?: (keys: string[], pageRows: T[]) => void;
  /** Barra de seleção da tela (ex.: o envio em lote); só é montada com linha marcada. Sem ela vale `SelectionBar`. */
  selectionBar?: (count: number) => ReactNode;
  /** Totais da lista acima da tabela (R5); calculados sobre o filtro inteiro (`counts`), recebe a página carregada. */
  summary?: (page: Page<T>, filters: { get: (k: string) => string; set: (k: string, v: string) => void }) => ReactNode;
  /** Verdadeiro: o `summary` continua à vista quando o filtro não traz nada, para o atalho marcado poder ser desfeito. */
  keepSummary?: boolean;
  /** Etiquetas dos filtros ligados, abaixo da barra (R3); recebe o mesmo que `filters`. */
  belowBar?: (p: { get: (k: string) => string; set: (k: string, v: string) => void; counts?: Record<string, number>; total?: number; clear: () => void }) => ReactNode;
  /** Identifica a consulta da tela no cache (uma por tela, sem repetir); o escopo e o endereço entram na chave. */
  cacheKey: string;
  columns: Column<T>[];
  fetchPage: (q: Query) => Promise<Page<T>>;
  rowKey: (row: T) => string;
  filterKeys?: string[];
  filters?: (p: { get: (k: string) => string; set: (k: string, v: string) => void; counts?: Record<string, number>; total?: number; clear: () => void }) => ReactNode;
  emptyAction?: ReactNode;
  // Textos próprios dos dois vazios (sem item / sem item com estes filtros); sem eles valem os padrões.
  // Pode ser uma função dos filtros atuais (ex.: vazio próprio de cada aba).
  texts?: Texts | ((get: (k: string) => string) => Texts);
  // Opcionais: abaixo de md a lista sai em cartões no lugar da tabela; `footer` recebe a página carregada (ex.: totais).
  cards?: (row: T) => ReactNode;
  footer?: (page: Page<T>) => ReactNode;
  /** Onde a lista vira cartões: "md" (768 px, por CSS, padrão) ou "sm" (640 px; só uma das duas existe no DOM). */
  cardsBelow?: "sm" | "md";
  /** Falso: sem caixa de busca (a rota não tem `q`). */
  search?: boolean;
  /** Com texto de ajuda, a busca usa `SearchBox` (canvas) e a barra alinha ao centro; sem ele, a caixa de sempre. */
  searchPlaceholder?: string;
  /** Paginação do canvas ("1–25 de 131"); sem ela vale a de sempre, até cada tela migrar. */
  canvasPagination?: boolean;
  /** Verdadeiro: com uma página só, não há rodapé de paginação (canvas de Comunicados). */
  pagerOnlyIfNeeded?: boolean;
  /** Os quatro estados no visual do canvas (cartão); sem isso valem os de sempre, até cada tela migrar. */
  canvasStates?: boolean;
  /** Cabeçalho da tela acima da busca; recebe os totais da lista (ex.: subtítulo com a contagem). */
  header?: (p: { counts?: Record<string, number>; total?: number; get: (k: string) => string; set: (k: string, v: string) => void }) => ReactNode;
  /** Tabela dentro de um cartão com borda arredondada (canvas); sem a prop, a tabela fica solta. */
  tableCard?: boolean;
  /** Valor de filtro quando o endereço não traz o parâmetro (ex.: `{ status: "ACTIVE" }`). A tela grava um valor próprio (ex.: "ALL") para o "Todos" não reaplicar o padrão. */
  defaultFilters?: Record<string, string>;
  /** Filtros que são abas da tela (ex.: "view"): não contam como filtro, então a aba vazia mostra o vazio dela, sem "Limpar filtros". */
  tabKeys?: string[];
  /** Linha da tabela clicável (o link do nome continua sendo o alvo do teclado). */
  onRowClick?: (row: T) => void;
  /** Classe extra da linha da tabela (ex.: esmaecer o que está desativado). */
  rowClassName?: (row: T) => string | undefined;
  /** Textos e ação extra do cartão de erro do canvas (ex.: "Falar com o suporte"); só valem com `canvasStates`. */
  errorTitle?: string;
  errorText?: string;
  errorSecondary?: ReactNode;
}) {
  const { t } = useTranslation();
  const { get, set, clear } = useQueryParams();
  const narrow = useBelowSm();
  const cardsOnly = cardsBelow === "sm" && !!cards;
  const tableRef = useRef<HTMLDivElement>(null);
  const [ownSelected, setOwnSelected] = useState<string[]>([]);
  const selected = selectedProp ?? ownSelected;
  const setSelected = (keys: string[], rows: T[]) => (onSelectionChange ? onSelectionChange(keys, rows) : setOwnSelected(keys));

  const q = get("q");
  const rawPage = Number(get("pagina"));
  const pagina = Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1;
  const rawOrder = get("ordem");
  const ordem = columns.some((c) => c.sortable && c.key === rawOrder.replace(/^-/, "")) ? rawOrder : "";
  const rawSize = Number(get("tamanho"));
  const tamanho = (PAGE_SIZES as readonly number[]).includes(rawSize) ? rawSize : DEFAULT_PAGE_SIZE;
  const getF = (k: string) => get(k) || defaultFilters[k] || "";
  const filtros = Object.fromEntries(filterKeys.map((k) => [k, getF(k)]).filter(([, v]) => v));
  const filtrosKey = JSON.stringify(filtros);
  // O padrão da tela não conta como filtro: sem resultado nele, o vazio é o de "nada ainda".
  const hasFilter = Boolean(q) || Object.entries(filtros).some(([k, v]) => v !== defaultFilters[k] && !tabKeys.includes(k));

  // Consulta guardada em cache (chave: escopo + tela + endereço): voltar a ela mostra o dado guardado, sem esqueleto, e busca por trás.
  // `fetchPage` muda de identidade a cada montagem, então a chave é o `cacheKey`; a função mais recente é a que roda.
  const fetchRef = useRef(fetchPage);
  const seenFetch = useRef(fetchPage);
  // Antes dos efeitos da consulta, para a busca que a mudança de chave dispara já usar a função nova.
  useLayoutEffect(() => {
    fetchRef.current = fetchPage;
  }, [fetchPage]);
  const query = useScopedQuery<Page<T>>(["list", cacheKey, q, pagina, ordem, filtrosKey, tamanho], () => fetchRef.current({ q, pagina, ordem, filtros: JSON.parse(filtrosKey), tamanho }));
  // Identidade nova de `fetchPage` depois da montagem (a tela recarregou, ou a lista vem de dado local que mudou) busca de novo; sem duplicar uma busca em curso.
  const { refetch } = query;
  useEffect(() => {
    if (seenFetch.current === fetchPage) return;
    seenFetch.current = fetchPage;
    void refetch({ cancelRefetch: false });
  }, [fetchPage, refetch]);
  const data = query.data;
  // Página fora do intervalo: volta para a primeira, sem erro (CA6).
  const outOfRange = !!data && pagina > 1 && data.rows.length === 0;
  useEffect(() => {
    if (outOfRange) set({ pagina: "" }, true);
  }, [outOfRange, set]);
  const failure = (query.error as { status?: number } | null)?.status === 403 ? "forbidden" : "error";
  const state =
    data && !outOfRange
      ? { s: "ok" as const, data }
      : query.isError && !query.isFetching
        ? { s: failure, data: undefined }
        : { s: "loading" as const, data: undefined };
  // Os totais auxiliares ficam à vista enquanto a página seguinte carrega.
  const [seen, setSeen] = useState<Page<T>>();
  const [last, setLast] = useState<{ counts?: Record<string, number>; total?: number }>({});
  if (state.data && state.data !== seen) {
    setSeen(state.data);
    setLast((l) => ({ counts: state.data.counts ?? l.counts, total: state.data.total }));
  }
  const lastCounts = last.counts;
  const lastTotal = last.total;

  const tx = typeof texts === "function" ? texts(getF) : texts;
  const variant = canvasStates ? "card" : undefined;
  let body: ReactNode;
  if (state.s === "loading" && canvasStates)
    body =
      cardsOnly && narrow ? (
        <div role="status" className="flex flex-col gap-3">
          <div className="sr-only">{t("states.loadingCard")}</div>
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} aria-hidden="true" className="flex items-center gap-3 rounded-md border p-3">
              <div className="size-9 shrink-0 animate-pulse rounded-full bg-neutral" />
              <div className="flex flex-1 flex-col gap-2">
                <div className="h-3 w-1/2 animate-pulse rounded-md bg-neutral" />
                <div className="h-3 w-3/4 animate-pulse rounded-md bg-neutral" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <TableSkeleton columns={columns} />
      );
  else if (state.s === "loading") body = <LoadingState variant={variant} />;
  else if (state.s === "error") body = <ErrorState variant={variant} title={errorTitle} text={errorText} secondary={errorSecondary} onRetry={() => void query.refetch()} />;
  else if (state.s === "forbidden") body = <ForbiddenState variant={variant} />;
  else if (state.data!.total === 0 && hasFilter)
    body = (
      <>
        {keepSummary && summary?.(state.data!, { get: getF, set: (k, v) => set({ [k]: v }) })}
        <EmptyState
          variant={variant}
          title={tx?.noResultTitle ?? t("query.noResultTitle")}
          text={tx?.noResultText ?? t("query.noResultText")}
          action={
            <Button className="min-h-11" onClick={clear}>
              {t("query.clear")}
            </Button>
          }
        />
      </>
    );
  else if (state.data!.total === 0) body = <EmptyState variant={variant} title={tx?.emptyTitle} text={tx?.emptyText} action={emptyAction} />;
  else {
    const Pager = canvasPagination || listLayout ? CanvasPagination : Pagination;
    const pages = Math.max(1, Math.ceil(state.data!.total / tamanho));
    // D6: trocar de página leva ao topo da tabela, não da página; o rodapé continua à vista.
    const goTo = (p: number) => {
      if (tableRef.current) tableRef.current.scrollTop = 0;
      set({ pagina: String(p) });
    };
    const showPager = !(pagerOnlyIfNeeded && pages === 1);
    body = (
      <>
        {selected.length > 0 && (selectionBar ? selectionBar(selected.length) : <SelectionBar count={selected.length} />)}
        {summary?.(state.data!, { get: getF, set: (k, v) => set({ [k]: v }) })}
        {!(cardsOnly && narrow) && (
          <div
            ref={tableRef}
            className={cn(
              cards && !cardsOnly && "hidden md:block",
              (tableCard || listLayout) && "rounded-card border bg-card",
              tableCard && !listLayout && "overflow-hidden",
              listLayout && "max-h-[calc(100dvh-20rem)] overflow-auto",
            )}
          >
            <DataTable
              list={listLayout}
              columns={columns}
              rows={state.data!.rows}
              rowKey={rowKey}
              onRowClick={onRowClick}
              rowClassName={rowClassName}
              order={ordem}
              onOrder={(o) => set({ ordem: o })}
              selectable={selectable}
              selected={selected}
              onSelectionChange={(keys) => setSelected(keys, state.data!.rows)}
            />
          </div>
        )}
        {cards && (!cardsOnly || narrow) && (
          <ul className={cardsOnly ? "flex flex-col gap-3" : "flex flex-col gap-3 md:hidden"}>
            {state.data!.rows.map((r) => (
              <li key={rowKey(r)} className="rounded-md border p-3">
                {cards(r)}
              </li>
            ))}
          </ul>
        )}
        {listLayout ? (
          <ListFooter
            page={pagina}
            pages={pages}
            total={state.data!.total}
            size={tamanho}
            onPage={goTo}
            onSize={(s) => set({ tamanho: s === DEFAULT_PAGE_SIZE ? "" : String(s) })}
          />
        ) : (
          showPager && (
            <Pager
              page={pagina}
              pages={pages}
              total={state.data!.total}
              size={tamanho}
              onPage={goTo}
              // Trocar o tamanho volta para a página 1; o padrão não aparece no endereço.
              onSize={(s) => set({ tamanho: s === DEFAULT_PAGE_SIZE ? "" : String(s) })}
            />
          )
        )}
        {footer?.(state.data!)}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {header?.({ counts: lastCounts, total: lastTotal, get: getF, set: (k, v) => set({ [k]: v }) })}
      <form role="search" className={searchPlaceholder ? "flex flex-wrap items-center gap-2" : "flex flex-wrap items-end gap-2"} onSubmit={(e) => e.preventDefault()}>
        {search && searchPlaceholder && <SearchBox className="w-full sm:w-80" aria-label={t("query.search")} placeholder={searchPlaceholder} value={q} onChange={(v) => set({ q: v })} />}
        {search && !searchPlaceholder && (
          <input
            type="search"
            aria-label={t("query.search")}
            className="min-h-11 min-w-0 flex-1 rounded-md border bg-background px-3"
            value={q}
            onChange={(e) => set({ q: e.target.value })}
          />
        )}
        {filters?.({ get: getF, set: (k, v) => set({ [k]: v }), counts: lastCounts, total: lastTotal, clear })}
      </form>
      {belowBar?.({ get: getF, set: (k, v) => set({ [k]: v }), counts: lastCounts, total: lastTotal, clear })}
      {body}
    </div>
  );
}
