import { useCallback, useState } from "react";
import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Navigate, Outlet, useLocation, useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { ListPage } from "@/components/query/ListPage";
import { type Page, type Query } from "@/components/query/QueryPage";
import type { Column } from "@/components/query/DataTable";
import { TotalsCards } from "@/components/query/TotalsCards";
import { listSearch } from "@/components/query/useListTo";
import { RowSelect } from "@/components/query/RowSelect";
import { SelectionBar } from "@/components/query/SelectionBar";
import { useRowSelection } from "@/components/query/useRowSelection";
import { BatchPaymentDialog } from "@/features/payments/BatchPaymentDialog";
import { ReadOnlyFree } from "@/features/subscription/ReadOnlyContext";
import { SupportLink } from "@/features/auth/SupportContact";
import { usePermissions } from "@/features/permissions/usePermissions";
import { useSelectedUnit } from "@/features/units/UnitScopeProvider";
import { formatCurrency, formatDate } from "@/lib/format";
import type { ChargeRow } from "./types";
import { BatchCancelDialog } from "./BatchCancelDialog";
import { ChargeCard, ChargeStudent, MethodCell, modalityText, monthText, StatusCell, TypeCell, useReference } from "./ChargeCards";
import { chargeQuick, useChargeSections } from "./ChargeFilters";
import { ChargeRowMenu } from "./ChargeRowMenu";
import { OneOffChargeDialog } from "./OneOffChargeDialog";
import type { ChargesOutlet } from "./ChargePanelPage";
import { fetchCharges } from "./useCharges";
import { PageHeader } from "@/components/ui/page-header";

const FILTER_KEYS = ["quick", "status", "type", "modalityId", "classId"];
// R5: os atalhos dos cartões Em aberto e Pago são filtros de situação com vários valores.
const OPEN_STATUSES = "PENDING,DUE_TODAY,OVERDUE,IN_REVIEW";
const PAID_STATUSES = "PAID,PAID_LATE";
// O que o cancelamento em lote aceita: em aberto ou já cancelada (sem efeito).
const CANCELABLE = ["PENDING", "DUE_TODAY", "OVERDUE", "CANCELED"];
// O que o pagamento em grupo aceita: só em aberto.
const PAYABLE = ["PENDING", "DUE_TODAY", "OVERDUE"];

function Content() {
  const { t } = useTranslation();
  // O painel é a rota-filha /cobrancas/:id; depois de cancelar ou renegociar a lista é recarregada.
  const { search } = useLocation();
  const navigate = useNavigate();
  const reference = useReference();
  const sections = useChargeSections();
  const [version, setVersion] = useState(0);
  const [creating, setCreating] = useState(false);
  // RF-COB-07: "Nova cobrança" só para quem tem cobranças completo; o servidor segue sendo a barreira.
  const { permissions } = usePermissions();
  const canCreate = permissions?.COLLECTIONS === "FULL";
  // Cancelar é a única ação em lote: sem a liberação (RN-ACE-32), não há o que selecionar.
  const canSelect = canCreate && permissions?.CHARGE_CANCEL !== "NONE";
  // A unidade vem da barra: "todas" não filtra. A identidade de fetchPage muda só quando a unidade muda.
  const { unitId } = useSelectedUnit();
  const fetchPage = useCallback((q: Query) => fetchCharges(q, unitId), [unitId]);
  const selection = useRowSelection<ChargeRow>(unitId);
  const [canceling, setCanceling] = useState(false);
  const [paying, setPaying] = useState(false);
  const unpayable = selection.rows.filter((r) => !PAYABLE.includes(r.status)).length;
  const blocked = selection.rows.filter((r) => !CANCELABLE.includes(r.status)).length;
  const selectionBar = () => (
    <SelectionBar count={selection.count} tooMany={selection.tooMany ? t("query.tooMany") : undefined} onClear={selection.clear}>
      {/* RN-ASS-28: registrar pagamento segue livre em Somente leitura. */}
      <ReadOnlyFree>
        <Button writes type="button" className="min-h-11" disabled={selection.tooMany || unpayable > 0} onClick={() => setPaying(true)}>
          {t("charges.bulk.pay")}
        </Button>
      </ReadOnlyFree>
      <Button writes type="button" variant="dangerSolid" className="min-h-11" disabled={selection.tooMany || blocked > 0} onClick={() => setCanceling(true)}>
        {t("charges.bulk.cancel")}
      </Button>
      {unpayable > 0 && <span className="text-sm text-muted-foreground">{t("charges.bulk.payBlocked", { count: unpayable })}</span>}
      {blocked > 0 && <span className="text-sm text-muted-foreground">{t("charges.bulk.blocked", { count: blocked })}</span>}
    </SelectionBar>
  );
  const reload = () => setVersion((v) => v + 1);
  // Depois de uma ação em lote: nada fica marcado e a lista é relida.
  const restart = () => {
    selection.clear();
    reload();
  };
  const open = (id: string) => void navigate({ pathname: `/cobrancas/${id}`, search: listSearch(search) });
  const create = (
    <Button writes className="min-h-11" onClick={() => setCreating(true)} aria-label={t("charges.creation.openLabel")}>
      <Plus aria-hidden="true" />
      {t("charges.creation.open")}
    </Button>
  );
  // R1: só o título; "Nova" é a ação principal da lista. Atrasos e Recebimentos vêm do menu.
  const header = () => <PageHeader title={t("charges.title")} />;
  const columns: Column<ChargeRow>[] = [
    { key: "student", label: t("charges.columns.student"), sortable: true, render: (r) => <ChargeStudent row={r} /> },
    { key: "type", label: t("charges.columns.type"), render: (r) => <TypeCell row={r} onOpen={open} /> },
    { key: "modality", label: t("charges.columns.modality"), render: (r) => modalityText(r) ?? t("format.empty") },
    { key: "month", label: t("charges.columns.month"), render: (r) => monthText(r) ?? t("format.empty") },
    { key: "amount", label: t("charges.columns.amount"), sortable: true, numeric: true, render: (r) => formatCurrency(r.amountCents) },
    { key: "dueOn", label: t("charges.columns.dueOn"), sortable: true, render: (r) => formatDate(r.dueOn) },
    { key: "status", label: t("charges.columns.status"), render: (r) => <StatusCell row={r} /> },
    { key: "method", label: t("charges.columns.method"), render: (r) => <MethodCell row={r} /> },
    { key: "createdBy", label: t("charges.columns.createdBy"), render: (r) => r.createdBy?.name ?? t("format.system") },
    {
      key: "actions",
      label: t("charges.columns.actions"),
      hideLabel: true,
      render: (r) => <ChargeRowMenu row={r} label={t("charges.menu.label", { student: r.student.name, reference: reference(r) })} onOpen={() => open(r.id)} onDone={reload} />,
    },
  ];
  // Totais acima da tabela (R3 a R5): somam o filtro inteiro (`counts`), não só a página. Em aberto e Pago são atalhos do filtro de situação.
  const summary = (page: Page<ChargeRow>, { get, set }: { get: (k: string) => string; set: (k: string, v: string) => void }) => {
    const c = page.counts;
    const total = c?.totalCents ?? 0, paid = c?.paidCents ?? 0, open = c?.openCents ?? 0, other = Math.max(0, total - paid - open);
    const shortcut = (id: string, label: string, value: number, statuses: string, hint?: string) => ({
      id, label, value: formatCurrency(value), hint, active: get("status") === statuses, onClick: () => set("status", get("status") === statuses ? "" : statuses),
    });
    // RN-ACE-32 (D2): sem o faturamento não há Total nem Pago; o que está em aberto e vencido continua.
    const hidden = c !== undefined && c.totalCents === undefined;
    const openCard = () => shortcut("open", t("charges.cards.open"), open, OPEN_STATUSES, t("charges.cards.overdue", { value: formatCurrency(c?.overdueCents ?? 0) }));
    if (hidden) return <TotalsCards cards={[openCard()]} />;
    return (
      <TotalsCards
        cards={[
          {
            id: "total",
            label: t("charges.cards.total"),
            value: formatCurrency(total),
            hint: t("charges.cards.count", { count: c?.totalCount ?? page.total }),
            composition: [
              { label: t("charges.cards.paid"), valueText: formatCurrency(paid), cents: paid, tone: "ok" },
              { label: t("charges.cards.open"), valueText: formatCurrency(open), cents: open, tone: "warn" },
              ...(other > 0 ? [{ label: t("charges.cards.other"), valueText: formatCurrency(other), cents: other, tone: "muted" as const }] : []),
            ],
            help: other > 0 ? t("charges.cards.otherHelp") : undefined,
          },
          openCard(),
          shortcut("paid", t("charges.cards.paid"), paid, PAID_STATUSES),
        ]}
      />
    );
  };
  return (
    <div className="flex flex-col gap-4">
      <ListPage
        cacheKey="charges"
        key={version}
        header={header}
        searchPlaceholder={t("charges.search")}
        searchInSheet
        errorTitle={t("charges.errorTitle")}
        errorText={t("charges.errorText")}
        errorSecondary={<SupportLink />}
        columns={columns}
        cards={(r) => (
          <ChargeCard
            row={r}
            onOpen={open}
            select={canSelect ? <RowSelect label={t("charges.bulk.selectOne", { student: r.student.name, reference: reference(r) })} checked={selection.has(r.id)} onToggle={() => selection.toggle(r)} /> : undefined}
          />
        )}
        selectable={canSelect}
        selected={selection.keys}
        onSelectionChange={selection.select}
        selectionBar={selectionBar}
        fetchPage={fetchPage}
        rowKey={(r) => r.id}
        onRowClick={(r) => open(r.id)}
        filterKeys={FILTER_KEYS}
        sections={sections}
        period
        quick={(p) => chargeQuick(t, p)}
        summary={summary}
        keepSummary
        primaryAction={canCreate ? create : undefined}
      />
      <Outlet context={{ reload } satisfies ChargesOutlet} />
      {canceling && (
        <BatchCancelDialog
          charges={selection.rows}
          onClose={() => setCanceling(false)}
          onDone={restart}
        />
      )}
      {paying && <BatchPaymentDialog charges={selection.rows} onClose={() => setPaying(false)} onDone={restart} onStale={restart} />}
      {creating && <OneOffChargeDialog onClose={() => setCreating(false)} onDone={reload} />}
    </div>
  );
}

// RF-COB-01: lista de cobranças da gestão; a barreira de dados é o servidor (403 vira "sem permissão" na própria lista).
export function ChargesPage() {
  // Endereço antigo (RNF-27): `?cobranca=<id>` chega a `/cobrancas/<id>`, com os demais parâmetros.
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  const old = params.get("cobranca");
  if (!old) return <Content />;
  params.delete("cobranca");
  const qs = params.toString();
  return <Navigate replace to={{ pathname: `/cobrancas/${old}`, search: qs ? `?${qs}` : "" }} />;
}
