import { reasonLabel } from "@/features/reasons/reasonLabel";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { CanvasPagination, DEFAULT_PAGE_SIZE, PAGE_SIZES } from "@/components/query/Pagination";
import { QueryPrefix, useQueryParams } from "@/components/query/useQueryParams";
import { DataTable, type Column } from "@/components/query/DataTable";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { PillFilter } from "@/components/ui/pill-filter";
import { formatDateTime } from "@/lib/format";
import type { StudentHistoryEntry } from "./types";
import { useStudentHistory } from "./useStudentRecord";

const FINANCIAL_PREFIXES = ["charge.", "payment.", "reminder."];
// D5: a Área vem do prefixo do código da ação; o que não é de cobrança (ou é desconhecido) é "Alunos".
export const historyArea = (action: string) => (FINANCIAL_PREFIXES.some((p) => action.startsWith(p)) ? "FINANCIAL" : "STUDENTS");

// RF-ALU-03: auditoria do aluno em texto, da mais recente para a mais antiga; sem valores antes e depois (D6).
// Área, período, página e tamanho ficam no endereço (RNF-27), com prefixo próprio para não valerem em outra aba.
export function RecordHistory({ id }: { id: string }) {
  return (
    <QueryPrefix.Provider value="historico.">
      <History id={id} />
    </QueryPrefix.Provider>
  );
}

function History({ id }: { id: string }) {
  const { t, i18n } = useTranslation();
  const k = "students.record.history.";
  const { get, set } = useQueryParams();
  const area = ["FINANCIAL", "STUDENTS"].find((v) => v === get("area")) ?? "";
  const period = get("periodo") === "all" ? "all" : "12m";
  const page = Math.max(1, Math.trunc(Number(get("pagina"))) || 1);
  const size = PAGE_SIZES.find((n) => n === Number(get("tamanho"))) ?? DEFAULT_PAGE_SIZE;
  const { status, data, reload } = useStudentHistory(id, `${area && `area=${area}&`}period=${period}&page=${page}&size=${size}`);
  // Sem nada nos 12 meses: pergunta se há ação mais antiga, para separar "nenhum registro" de "filtro sem resultado".
  const unfiltered = !area && period === "12m";
  const ever = useStudentHistory(id, unfiltered && data?.total === 0 ? "period=all&page=1&size=25" : null);
  const outOfRange = !!data && page > 1 && data.items.length === 0;
  useEffect(() => {
    if (outOfRange) set({ pagina: "" }, true);
  }, [outOfRange, set]);
  if (status === "loading") return <LoadingState />;
  if (status === "forbidden") return <ForbiddenState />;
  if (status === "error" || status === "notFound" || !data) return <ErrorState onRetry={reload} />;
  if (data.total === 0 && !area) {
    if (unfiltered && !ever.data) return ever.status === "error" ? <ErrorState onRetry={ever.reload} /> : <LoadingState />;
    if ((ever.data ?? data).total === 0) return <EmptyState text={t(`${k}empty`)} />;
  }
  // O código da ação tem ponto; a chave usa sublinhado. Ação sem texto mostra a frase genérica, nunca o código (R9).
  const label = (action: string) => {
    const key = `${k}actions.${action.replaceAll(".", "_")}`;
    return t(i18n.exists(key) ? key : `${k}unknown`);
  };
  const profile = (p: string | null) => (p && i18n.exists(`chooseLink.roles.${p}`) ? t(`chooseLink.roles.${p}`) : p);
  const who = (e: StudentHistoryEntry) => (e.actor ? [e.actor, profile(e.actorProfile)].filter(Boolean).join(" · ") : t(`${k}system`));
  const pages = Math.max(1, Math.ceil(data.total / size));
  const columns: Column<StudentHistoryEntry>[] = [
    { key: "at", label: t(`${k}columns.at`), render: (e) => <span className="whitespace-nowrap tabular-nums">{formatDateTime(e.at)}</span> },
    { key: "who", label: t(`${k}columns.who`), render: who },
    {
      key: "what",
      label: t(`${k}columns.what`),
      render: (e) => (
        <>
          <span className="break-words">{label(e.action)}</span>
          {(e.reason || e.reasonText) && <span className="block break-words text-xs text-muted-foreground">{t(`${k}reason`, { reason: reasonLabel(t, e.reason, e.reasonText) })}</span>}
        </>
      ),
    },
    { key: "area", label: t(`${k}columns.area`), render: (e) => t(`${k}areas.${historyArea(e.action)}`) },
  ];
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <PillFilter
          label={t(`${k}area`)}
          value={area}
          onChange={(v) => set({ area: v })}
          allLabel={t(`${k}all`)}
          options={(["FINANCIAL", "STUDENTS"] as const).map((a) => ({ id: a, name: t(`${k}areas.${a}`) }))}
        />
        <PillFilter
          label={t(`${k}period`)}
          value={period === "12m" ? "" : period}
          onChange={(v) => set({ periodo: v })}
          allLabel={t(`${k}last12`)}
          options={[{ id: "all", name: t(`${k}allTime`) }]}
        />
      </div>
      {data.total === 0 ? (
        <EmptyState text={t(`${k}noResult`)} />
      ) : (
        <>
          <DataTable columns={columns} rows={data.items} rowKey={(e) => `${e.at}-${e.action}`} order="" onOrder={() => {}} />
          <CanvasPagination page={Math.min(page, pages)} pages={pages} total={data.total} size={size} onPage={(p) => set({ pagina: String(p) })} onSize={(n) => set({ tamanho: String(n) })} />
        </>
      )}
    </div>
  );
}
