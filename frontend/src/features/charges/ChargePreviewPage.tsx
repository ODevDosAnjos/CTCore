import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Column } from "@/components/query/DataTable";
import { FilterChips } from "@/components/query/FilterChips";
import { ListPage } from "@/components/query/ListPage";
import type { Page, Query } from "@/components/query/QueryPage";
import { RowCard } from "@/components/query/RowCard";
import { TotalsCards } from "@/components/query/TotalsCards";
import { useQueryParams } from "@/components/query/useQueryParams";
import { PageHeader } from "@/components/ui/page-header";
import { SupportLink } from "@/features/auth/SupportContact";
import { usePermissions } from "@/features/permissions/usePermissions";
import { useReadOnly } from "@/features/subscription/ReadOnlyContext";
import { useSelectedUnit } from "@/features/units/UnitScopeProvider";
import { formatCurrency } from "@/lib/format";
import { DayLink, LineActions, StudentLink, useSigned } from "./ChargePreviewRows";
import type { PreviewDay, PreviewLine, PreviewSkipped } from "./types";
import { fetchChargePreview } from "./useChargePreview";

const SKIPPED = "nao-cobrados";
type Row = PreviewDay | PreviewLine | PreviewSkipped;

const monthName = (month: number) => new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2000, month - 1, 15)));
const plain = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

function Content() {
  const { t, i18n } = useTranslation();
  const signed = useSigned();
  const { unitId } = useSelectedUnit();
  const { permissions } = usePermissions();
  const readOnly = useReadOnly();
  const canAdjust = permissions?.COLLECTIONS === "FULL" && !readOnly;
  const { get, set } = useQueryParams();
  // Valor desconhecido no endereço mostra a visão por dia.
  const dia = /^\d{1,2}$/.test(get("dia")) ? get("dia") : "";
  const view = get("lista") === SKIPPED ? "skipped" : dia ? "lines" : "days";
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);

  // A rota traz tudo de uma vez: a visão, a busca por nome e a página são escolhidas aqui. `version` muda a identidade e busca de novo.
  const fetchPage = useCallback(
    async (q: Query): Promise<Page<Row>> => {
      void version;
      const data = await fetchChargePreview(unitId ?? null);
      const skippedOnly = view === "days" && data.count === 0 && data.skipped.length > 0;
      // Sem nada a gerar e com alguém fora: a lista dos não cobrados é o que há para ver, e o cartão continua à mão.
      if (skippedOnly) set({ lista: SKIPPED }, true);
      let rows: Row[] = data.days;
      if (view === "lines") rows = data.days.filter((d) => String(Number(d.dueOn.slice(8, 10))) === dia).flatMap((d) => d.lines);
      if (view === "skipped") rows = data.skipped;
      if (view !== "days" && q.q) rows = rows.filter((r) => plain((r as PreviewLine).student).includes(plain(q.q)));
      return {
        rows: rows.slice((q.pagina - 1) * q.tamanho, q.pagina * q.tamanho),
        total: rows.length,
        counts: {
          totalCents: data.totalCents,
          previousCents: data.previousMonthTotalCents,
          count: data.count,
          skipped: data.skipped.length,
          month: Number(data.referenceMonth.slice(5, 7)),
        },
      };
    },
    [unitId, view, dia, version, set],
  );

  const unit: Column<Row>[] = unitId ? [] : [{ key: "unit", label: t("charges.preview.columns.unit"), render: (r) => (r as PreviewLine).unit }];
  const student: Column<Row> = {
    key: "student",
    label: t("charges.preview.columns.student"),
    render: (r) => <StudentLink id={(r as PreviewLine).studentId} name={(r as PreviewLine).student} />,
  };
  const modality: Column<Row> = { key: "modality", label: t("charges.preview.columns.modality"), render: (r) => (r as PreviewLine).modality };
  const money = (cents: number) => <span className="whitespace-nowrap tabular-nums">{formatCurrency(cents)}</span>;
  const discount = (cents: number) => (cents > 0 ? `− ${formatCurrency(cents)}` : t("format.empty"));
  // Motivo sem texto cai em "Não será cobrado" sem pedir a chave que não existe (o modo estrito do i18n lança) (B14).
  const reason = (r: string) => t(i18n.exists(`charges.preview.reasons.${r}`) ? `charges.preview.reasons.${r}` : "charges.preview.reasons.OTHER");
  const diff = (d: PreviewDay) => signed(d.totalCents - d.previousTotalCents);

  const columns: Record<typeof view, Column<Row>[]> = {
    days: [
      { key: "due", label: t("charges.preview.columns.due"), render: (r) => <DayLink day={r as PreviewDay} /> },
      { key: "count", label: t("charges.preview.columns.count"), align: "center", render: (r) => <span className="tabular-nums">{(r as PreviewDay).count}</span> },
      { key: "total", label: t("charges.preview.columns.total"), align: "end", render: (r) => money((r as PreviewDay).totalCents) },
      { key: "diff", label: t("charges.preview.columns.diff"), align: "end", render: (r) => <span className="whitespace-nowrap tabular-nums">{diff(r as PreviewDay)}</span> },
    ],
    lines: [
      student,
      ...unit,
      modality,
      { key: "plan", label: t("charges.preview.columns.plan"), render: (r) => (r as PreviewLine).plan },
      { key: "discount", label: t("charges.preview.columns.discount"), align: "end", render: (r) => <span className="whitespace-nowrap tabular-nums">{discount((r as PreviewLine).discountCents)}</span> },
      { key: "amount", label: t("charges.preview.columns.amount"), align: "end", render: (r) => money((r as PreviewLine).amountCents) },
      {
        key: "actions",
        label: t("charges.preview.columns.actions"),
        hideLabel: true,
        render: (r) => (
          <span className="flex justify-end">
            <LineActions line={r as PreviewLine} canAdjust={canAdjust} onChanged={reload} />
          </span>
        ),
      },
    ],
    skipped: [student, ...unit, modality, { key: "reason", label: t("charges.preview.columns.reason"), render: (r) => reason((r as PreviewSkipped).reason) }],
  };

  const card = (r: Row) => {
    if (view === "days") {
      const d = r as PreviewDay;
      return (
        <RowCard
          title={<DayLink day={d} />}
          meta={
            <>
              <span className="tabular-nums">{t("charges.preview.cardLine", { count: d.count, total: formatCurrency(d.totalCents) })}</span>
              <span>{t("charges.preview.diffFor", { diff: diff(d) })}</span>
            </>
          }
        />
      );
    }
    const l = r as PreviewLine;
    const where = unitId ? l.modality : `${l.modality} · ${l.unit}`;
    return (
      <RowCard
        title={<StudentLink id={l.studentId} name={l.student} />}
        meta={
          view === "skipped" ? (
            <>
              <span>{where}</span>
              <span>{reason((r as PreviewSkipped).reason)}</span>
            </>
          ) : (
            <>
              <span>
                {where} · {l.plan}
              </span>
              {l.discountCents > 0 && <span>{t("charges.preview.discount", { amount: formatCurrency(l.discountCents) })}</span>}
              <span className="tabular-nums">{formatCurrency(l.amountCents)}</span>
            </>
          )
        }
        action={view === "lines" ? <LineActions line={l} canAdjust={canAdjust} onChanged={reload} /> : undefined}
      />
    );
  };

  // Totais do próximo dia 1º; "Não serão cobrados" filtra a lista (`lista` no endereço) e a etiqueta do dia desfaz o filtro dele.
  const summary = (page: Page<Row>) => {
    const c = page.counts!;
    const change = c.totalCents - c.previousCents;
    const previous = monthName(c.month - 1);
    const skippedOn = view === "skipped";
    return (
      <>
        {view === "lines" && <FilterChips chips={[{ id: "dia", text: t("charges.preview.dayChip", { day: dia }), onRemove: () => set({ dia: "", q: "" }) }]} onClear={() => set({ dia: "", q: "" })} />}
        <TotalsCards
          cards={[
            {
              id: "total",
              label: t("charges.preview.total"),
              value: formatCurrency(c.totalCents),
              hint: change === 0 ? t("charges.preview.sameAs", { month: previous }) : t("charges.preview.diffNote", { diff: signed(change), month: previous }),
            },
            { id: "count", label: t("charges.preview.count"), value: String(c.count) },
            {
              id: "skipped",
              label: t("charges.preview.skipped"),
              value: String(c.skipped),
              active: skippedOn,
              onClick: () => set({ lista: skippedOn ? "" : SKIPPED, dia: "", q: "" }),
            },
          ]}
        />
      </>
    );
  };

  return (
    <ListPage
      cacheKey="upcoming-charges"
      header={() => <PageHeader title={t("charges.preview.title")} />}
      search={view !== "days"}
      searchPlaceholder={t("charges.preview.searchStudent")}
      filterKeys={["dia", "lista"]}
      summary={summary}
      keepSummary
      errorTitle={t("charges.errorTitle")}
      errorText={t("charges.errorText")}
      errorSecondary={<SupportLink />}
      texts={{ emptyTitle: t("charges.preview.empty"), emptyText: t("charges.preview.emptyText") }}
      columns={columns[view]}
      cards={card}
      fetchPage={fetchPage}
      onRowClick={view === "days" ? (r) => set({ dia: String(Number((r as PreviewDay).dueOn.slice(8, 10))) }) : undefined}
      rowKey={(r) => {
        const x = r as Partial<PreviewDay & PreviewLine & PreviewSkipped>;
        return x.dueOn ?? x.modalityRowId ?? `${x.studentId}-${x.modality}-${x.unit}-${x.reason}`;
      }}
    />
  );
}

// RF-COB-03: Próximas mensalidades, o que nasce no próximo dia 1º, com ajustes antes de gerar (RN-COB-02); sem período, sem gerar adiantado e sem
// trocar vencimento (RN-COB-01, RN-COB-06 retirada). A barreira de dados e de ações é o servidor.
export function ChargePreviewPage() {
  return <Content />;
}
