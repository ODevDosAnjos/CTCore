import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Banner } from "@/components/ui/banner";
import { FilterChips } from "@/components/query/FilterChips";
import { SelectionBar } from "@/components/query/SelectionBar";
import { useQueryParams } from "@/components/query/useQueryParams";
import { useRowSelection } from "@/components/query/useRowSelection";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { ListPage } from "@/components/query/ListPage";
import { TotalsCards } from "@/components/query/TotalsCards";
import { type Page } from "@/components/query/QueryPage";
import type { Column } from "@/components/query/DataTable";
import { SupportLink } from "@/features/auth/SupportContact";
import { useBlockOn, useOptionalPermissions } from "@/features/permissions/usePermissions";
import { formatCurrency } from "@/lib/format";
import { hrefOf } from "@/routes";
import { BlockCell, LastReminder, LateCell, OverdueCard, RowActions, Student, useOverdueReference } from "./OverdueRows";
import { SendReminderDialog } from "./SendReminderDialog";
import type { OverdueCharge } from "./types";
import { fetchOverdue } from "./useOverdue";

function Content() {
  const { t } = useTranslation();
  const reference = useOverdueReference();
  const { get, set } = useQueryParams();
  const blockOn = useBlockOn();
  // RN-INA-12: o recorte que vem do alerta, com as ações de quem decide o que fazer com o aluno.
  const faixa = get("faixa");
  const alert = faixa === "TWO_UNPAID";
  // A etiqueta que não vale no modo da academia (endereço guardado de antes de ligar ou desligar) sai do endereço.
  const known = useOptionalPermissions()?.functions !== undefined;
  const stale = known && faixa === (blockOn ? "TWO_UNPAID" : "BLOCKING_SOON");
  useEffect(() => {
    if (stale) set({ faixa: "" }, true);
  }, [stale, set]);
  const chips: Record<string, string> = { BLOCKING_SOON: t("charges.overdue.blockingSoon"), TWO_UNPAID: t("charges.overdue.twoUnpaid") };
  // "Configurar" abre a aba Regras da academia, onde ficam os lembretes.
  const configHref = `${hrefOf("academySettings")}?aba=regras`;
  // A seleção fica na tela e vale entre páginas; enviar a zera.
  const selection = useRowSelection<OverdueCharge>();
  const [version, setVersion] = useState(0);
  const [sending, setSending] = useState(false);
  const reload = () => setVersion((v) => v + 1);
  const targets = selection.rows.map((r) => ({ id: r.id, label: `${r.student.name} · ${reference(r)}` }));

  const columns: Column<OverdueCharge>[] = [
    { key: "student", label: t("charges.overdue.columns.student"), sortable: true, render: (r) => <Student row={r} /> },
    { key: "daysLate", label: t("charges.overdue.columns.daysLate"), sortable: true, render: (r) => <LateCell row={r} /> },
    { key: "amount", label: t("charges.overdue.columns.amount"), sortable: true, align: "end", render: (r) => <span className="whitespace-nowrap tabular-nums">{formatCurrency(r.amountCents)}</span> },
    { key: "lastReminder", label: t("charges.overdue.columns.lastReminder"), render: (r) => <LastReminder row={r} /> },
    ...(blockOn ? [{ key: "block", label: t("charges.overdue.columns.block"), render: (r: OverdueCharge) => <BlockCell row={r} /> }] : []),
    {
      key: "actions",
      label: t("charges.overdue.columns.actions"),
      hideLabel: true,
      render: (r) => (
        <span className="flex justify-end">
          <RowActions row={r} alert={alert} onDone={reload} />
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
      {/* issue 923: o recorte que vem do Início não tem cartão; a etiqueta o mostra e o remove. */}
      {faixa in chips && <FilterChips chips={[{ id: "faixa", text: chips[faixa], onRemove: () => set({ faixa: "" }) }]} onClear={() => set({ faixa: "" })} />}
    </>
  );
  // R9: a barra de envio em lote só existe com linha marcada.
  const selectionBar = () => (
    <SelectionBar count={selection.count} label={t("charges.overdue.selected", { count: selection.count })} tooMany={selection.tooMany ? t("charges.overdue.tooMany") : undefined}>
      <Button writes type="button" className="min-h-11" disabled={selection.tooMany} onClick={() => setSending(true)}>
        {t("charges.overdue.send")}
      </Button>
    </SelectionBar>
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
        selected={selection.keys}
        onSelectionChange={selection.select}
        selectionBar={selectionBar}
        errorTitle={t("charges.errorTitle")}
        errorText={t("charges.errorText")}
        errorSecondary={<SupportLink />}
        texts={{ emptyTitle: t("charges.overdue.emptyTitle"), emptyText: t("charges.overdue.emptyText") }}
        columns={columns}
        cards={(r) => <OverdueCard row={r} checked={selection.has(r.id)} alert={alert} onToggle={selection.toggle} onDone={reload} />}
        fetchPage={fetchOverdue}
        rowKey={(r) => r.id}
      />
      {sending && (
        <SendReminderDialog
          targets={targets}
          onClose={() => setSending(false)}
          onDone={() => {
            selection.clear();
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
