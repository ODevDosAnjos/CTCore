import { useCallback, useState } from "react";
import { AlertTriangle, CalendarClock, Plus, Wallet } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, Outlet, useLocation, useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { ListPage } from "@/components/query/ListPage";
import { type Page, type Query } from "@/components/query/QueryPage";
import type { Column } from "@/components/query/DataTable";
import { useBelowSm } from "@/components/query/useBelowSm";
import { useQueryParams } from "@/components/query/useQueryParams";
import { listSearch } from "@/components/query/useListTo";
import { SupportLink } from "@/features/auth/SupportContact";
import { usePermissions } from "@/features/permissions/usePermissions";
import { useSelectedUnit } from "@/features/units/UnitScopeProvider";
import { formatCurrency, formatDate } from "@/lib/format";
import type { ChargeRow } from "./types";
import { ChargeCard, ChargeStudent, MethodCell, ReferenceCell, StatusCell, useReference } from "./ChargeCards";
import { ChargeTabs, useChargeSections } from "./ChargeFilters";
import { ChargeRowMenu } from "./ChargeRowMenu";
import { OneOffChargeDialog } from "./OneOffChargeDialog";
import type { ChargesOutlet } from "./ChargePanelPage";
import { fetchCharges } from "./useCharges";
import { PageHeader } from "@/components/ui/page-header";

const FILTER_KEYS = ["quick", "status", "type", "modalityId", "classId"];

function Content() {
  const { t } = useTranslation();
  // O painel é a rota-filha /cobrancas/:id; depois de cancelar ou renegociar a lista é recarregada.
  const { get } = useQueryParams();
  const { search } = useLocation();
  const navigate = useNavigate();
  const narrow = useBelowSm();
  const reference = useReference();
  const sections = useChargeSections();
  const [version, setVersion] = useState(0);
  const [creating, setCreating] = useState(false);
  // RF-COB-07: "Nova cobrança" só para quem tem cobranças completo; o servidor segue sendo a barreira.
  const canCreate = usePermissions().permissions?.COLLECTIONS === "FULL";
  // A unidade vem da barra: "todas" não filtra. A identidade de fetchPage muda só quando a unidade muda.
  const { unitId } = useSelectedUnit();
  const fetchPage = useCallback((q: Query) => fetchCharges(q, unitId), [unitId]);
  const reload = () => setVersion((v) => v + 1);
  const open = (id: string) => void navigate({ pathname: `/cobrancas/${id}`, search: listSearch(search) });
  const quick = get("quick");
  const create = (
    <Button className={narrow ? "min-h-11 w-full" : "min-h-11"} onClick={() => setCreating(true)} aria-label={t("charges.creation.openLabel")}>
      <Plus aria-hidden="true" />
      {t("charges.creation.open")}
    </Button>
  );
  const header = () => {
    if (narrow) return <PageHeader title={t("charges.title")} />;
    return (
      <PageHeader
        title={t("charges.title")}
        actions={
          <>
            <Button asChild variant="outline" className="min-h-11">
              <Link to="/cobrancas/recebimentos">
                <Wallet aria-hidden="true" />
                {t("charges.daily.open")}
              </Link>
            </Button>
            <Button asChild variant="outline" className="min-h-11">
              <Link to="/cobrancas/previa">
                <CalendarClock aria-hidden="true" />
                {t("charges.preview.open")}
              </Link>
            </Button>
            <Button asChild variant="outline" className="min-h-11">
              <Link to="/cobrancas/atrasados">
                <AlertTriangle aria-hidden="true" />
                {t("charges.seeOverdue")}
              </Link>
            </Button>
            {canCreate && create}
          </>
        }
      />
    );
  };
  const columns: Column<ChargeRow>[] = [
    { key: "student", label: t("charges.columns.student"), sortable: true, render: (r) => <ChargeStudent row={r} /> },
    { key: "reference", label: t("charges.columns.reference"), render: (r) => <ReferenceCell row={r} onOpen={open} /> },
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
  // Totais (RNF-51, RF-COB-01, D2 da issue 652): "N de T cobranças" sob as duas primeiras colunas, o total sob Valor, o Em aberto sob Situação e o Pago
  // sob Meio, alinhados às colunas (a última linha, fixa embaixo; somam o que está filtrado, não só a página). No celular, só na aba Em atraso.
  const totals = (page: Page<ChargeRow>) => {
    const c = page.counts;
    return (
      <>
        <td colSpan={2} className="px-3">
          {t("charges.footer", { count: page.rows.length, total: c?.totalCount ?? page.total })}
        </td>
        <td className="px-3 text-right tabular-nums">{formatCurrency(c?.totalCents ?? 0)}</td>
        <td />
        <td className="px-3 text-right tabular-nums">{t("charges.footerOpen", { amount: formatCurrency(c?.openCents ?? 0) })}</td>
        <td className="px-3 text-right tabular-nums">{t("charges.footerPaid", { amount: formatCurrency(c?.paidCents ?? 0) })}</td>
        <td colSpan={2} />
      </>
    );
  };
  const footer = (page: Page<ChargeRow>) => {
    const c = page.counts;
    const sum = formatCurrency(c?.totalCents ?? 0);
    if (narrow)
      return quick === "OVERDUE" ? (
        <p className="flex items-center justify-between rounded-md border bg-card px-4 py-3 text-sm font-medium">
          <span>{t("charges.footerLate", { count: c?.totalCount ?? page.total })}</span>
          <span className="tabular-nums">{sum}</span>
        </p>
      ) : null;
    return null;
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
        cards={(r) => <ChargeCard row={r} onOpen={open} />}
        fetchPage={fetchPage}
        rowKey={(r) => r.id}
        onRowClick={(r) => open(r.id)}
        filterKeys={FILTER_KEYS}
        sections={sections}
        period
        tabs={(p) => <ChargeTabs get={p.get} set={p.set} counts={p.counts} />}
        totals={totals}
        footer={footer}
      />
      {canCreate && narrow && create}
      <Outlet context={{ reload } satisfies ChargesOutlet} />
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
