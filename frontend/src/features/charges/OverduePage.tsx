import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { ListPage } from "@/components/query/ListPage";
import { TotalsCards } from "@/components/query/TotalsCards";
import { type Page, type Query } from "@/components/query/QueryPage";
import type { Column } from "@/components/query/DataTable";
import { SupportLink } from "@/features/auth/SupportContact";
import { useSelectedUnit, useUnitScope } from "@/features/units/UnitScopeProvider";
import { formatCurrency } from "@/lib/format";
import { hrefOf } from "@/routes";
import { BlockCell, LastReminder, LateCell, OverdueCard, RowActions, Student, useOverdueReference } from "./OverdueRows";
import { SendReminderDialog } from "./SendReminderDialog";
import type { OverdueCharge } from "./types";
import { fetchOverdue } from "./useOverdue";

const MAX_SEND = 100;

function Content() {
  const { t } = useTranslation();
  const reference = useOverdueReference();
  // A unidade vem da barra: "todas" não filtra. A identidade de fetchPage muda só quando a unidade muda.
  const scope = useUnitScope();
  const { unitId } = useSelectedUnit();
  // "Configurar" abre a aba Lembretes da unidade escolhida (ou da única ao alcance); sem uma, a lista de Unidades.
  const configId = unitId ?? (scope.units.length === 1 ? scope.units[0]?.id : undefined);
  const configHref = configId ? `${hrefOf("unitSettings", { id: configId })}?aba=reminders` : hrefOf("units");
  // A seleção fica na tela (id -> linha, para o resultado citar o aluno) e vale entre páginas; recarregar a lista a zera.
  const [selected, setSelected] = useState<Map<string, OverdueCharge>>(new Map());
  const [pageRows, setPageRows] = useState<OverdueCharge[]>([]);
  const [version, setVersion] = useState(0);
  const [sending, setSending] = useState(false);
  const fetchPage = useCallback(
    async (q: Query): Promise<Page<OverdueCharge>> => {
      const page = await fetchOverdue({ ...q, filtros: unitId ? { ...q.filtros, unitId } : q.filtros });
      setPageRows(page.rows);
      return page;
    },
    [unitId],
  );
  const reload = () => setVersion((v) => v + 1);

  const toggle = (row: OverdueCharge) =>
    setSelected((s) => {
      const next = new Map(s);
      if (!next.delete(row.id)) next.set(row.id, row);
      return next;
    });
  // A caixa do cabeçalho da tabela marca a página (R9); a seleção guarda as linhas para o resultado citar o aluno.
  const select = (keys: string[]) =>
    setSelected((s) => {
      const next = new Map<string, OverdueCharge>();
      for (const k of keys) {
        const row = s.get(k) ?? pageRows.find((r) => r.id === k);
        if (row) next.set(k, row);
      }
      return next;
    });
  const tooMany = selected.size > MAX_SEND;
  const targets = [...selected.values()].map((r) => ({ id: r.id, label: `${r.student.name} · ${reference(r)}` }));

  const columns: Column<OverdueCharge>[] = [
    { key: "student", label: t("charges.overdue.columns.student"), sortable: true, render: (r) => <Student row={r} /> },
    { key: "daysLate", label: t("charges.overdue.columns.daysLate"), sortable: true, render: (r) => <LateCell row={r} /> },
    { key: "amount", label: t("charges.overdue.columns.amount"), sortable: true, align: "end", render: (r) => <span className="whitespace-nowrap tabular-nums">{formatCurrency(r.amountCents)}</span> },
    { key: "lastReminder", label: t("charges.overdue.columns.lastReminder"), render: (r) => <LastReminder row={r} /> },
    { key: "block", label: t("charges.overdue.columns.block"), render: (r) => <BlockCell row={r} /> },
    {
      key: "actions",
      label: t("charges.overdue.columns.actions"),
      hideLabel: true,
      render: (r) => (
        <span className="flex justify-end">
          <RowActions row={r} onDone={reload} />
        </span>
      ),
    },
  ];

  // R6: totais do filtro inteiro (`counts`); "Até 30 dias" e "Mais de 30 dias" são atalhos da faixa (`faixa` no endereço).
  const summary = (page: Page<OverdueCharge>, { get, set }: { get: (k: string) => string; set: (k: string, v: string) => void }) => {
    const c = page.counts ?? {};
    const count = (n: number) => t("charges.overdue.cards.count", { count: n });
    const range = (id: "upTo30" | "over30", faixa: string) => ({
      id, label: t(`charges.overdue.cards.${id}`), value: formatCurrency(c[`${id}Cents`] ?? 0), hint: count(c[`${id}Count`] ?? 0),
      active: get("faixa") === faixa, onClick: () => set("faixa", get("faixa") === faixa ? "" : faixa),
    });
    return (
      <TotalsCards
        cards={[
          {
            id: "total",
            label: t("charges.overdue.cards.total"),
            value: formatCurrency(c.totalCents ?? 0),
            hint: count(c.count ?? page.total),
            composition: [
              { label: t("charges.overdue.cards.upTo30"), valueText: formatCurrency(c.upTo30Cents ?? 0), cents: c.upTo30Cents ?? 0, tone: "warn" },
              { label: t("charges.overdue.cards.over30"), valueText: formatCurrency(c.over30Cents ?? 0), cents: c.over30Cents ?? 0, tone: "danger" },
            ],
          },
          { id: "students", label: t("charges.overdue.cards.students"), value: String(c.students ?? 0) },
          range("upTo30", "UP_TO_30"),
          range("over30", "OVER_30"),
        ]}
      />
    );
  };

  // Cabeçalho, aviso dos lembretes automáticos e a barra do envio em lote ficam acima da lista.
  const header = () => (
    <>
      <PageHeader title={t("charges.overdue.title")} />
      <Banner tone="info">
        {t("charges.overdue.notice")}{" "}
        <Link to={configHref} className="font-medium underline">
          {t("charges.overdue.configure")}
        </Link>
      </Banner>
    </>
  );
  // R9: a barra de envio em lote só existe com linha marcada.
  const selectionBar = () => (
    <div className="flex flex-wrap items-center gap-3 rounded-md border bg-card px-3 py-2">
      <span className="text-sm font-medium" role="status">
        {t("charges.overdue.selected", { count: selected.size })}
      </span>
      <Button writes type="button" className="min-h-11" disabled={tooMany} onClick={() => setSending(true)}>
        {t("charges.overdue.send")}
      </Button>
      {tooMany && <Banner tone="danger">{t("charges.overdue.tooMany")}</Banner>}
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <ListPage
        cacheKey="overdue"
        key={version}
        header={header}
        search={false}
        filterKeys={["faixa"]}
        summary={summary}
        keepSummary
        selectable
        selected={[...selected.keys()]}
        onSelectionChange={select}
        selectionBar={selectionBar}
        errorTitle={t("charges.errorTitle")}
        errorText={t("charges.errorText")}
        errorSecondary={<SupportLink />}
        texts={{ emptyTitle: t("charges.overdue.emptyTitle"), emptyText: t("charges.overdue.emptyText") }}
        columns={columns}
        cards={(r) => <OverdueCard row={r} checked={selected.has(r.id)} onToggle={toggle} onDone={reload} />}
        fetchPage={fetchPage}
        rowKey={(r) => r.id}
      />
      {sending && (
        <SendReminderDialog
          targets={targets}
          onClose={() => setSending(false)}
          onDone={() => {
            setSelected(new Map());
            reload();
          }}
        />
      )}
    </div>
  );
}

// RF-COB-06: cobranças em atraso da gestão, com envio de lembrete em lote; a barreira de dados é o servidor (403 vira "sem permissão" na lista).
export function OverduePage() {
  return <Content />;
}
