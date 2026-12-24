import { useCallback, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router";
import type { TFunction } from "i18next";
import type { Column } from "@/components/query/DataTable";
import { ListPage } from "@/components/query/ListPage";
import { ListTabs } from "@/components/query/ListTabs";
import type { FilterSection, QuickFilter } from "@/components/query/FilterMenu";
import { type Query } from "@/components/query/QueryPage";
import { RowCard } from "@/components/query/RowCard";
import { RowMenu } from "@/components/query/RowMenu";
import { RowSelect } from "@/components/query/RowSelect";
import { SelectionBar } from "@/components/query/SelectionBar";
import { useRowSelection } from "@/components/query/useRowSelection";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { PersonAvatar, PersonRow } from "@/components/ui/person-row";
import { useSelectedUnit } from "@/features/units/UnitScopeProvider";
import { formatDate } from "@/lib/format";
import { ApprovedFlow } from "./ApprovedFlow";
import { BatchRefuseDialog } from "./BatchRefuseDialog";
import { RefuseRequestDialog } from "./RefuseRequestDialog";
import { requestDeadline, requestDetail } from "./RequestSummary";
import { REQUEST_KINDS, type PortalRequest } from "./types";
import { fetchPortalRequests, useReachableUnits } from "./usePortalRequests";

type Actions = { onApprove: (r: PortalRequest) => void; onRefuse: (r: PortalRequest) => void; onOpenRecord: (r: PortalRequest) => void };

// RNF-51: Aprovar (ou Abrir ficha, no encerramento) e Recusar (vermelho, por último) ficam no menu "⋯" da linha aberta.
function RowActions({ r, onApprove, onRefuse, onOpenRecord }: { r: PortalRequest } & Actions) {
  const { t } = useTranslation();
  if (r.status !== "OPEN") return null;
  return (
    <RowMenu
      label={t("portalRequests.actions.menuLabel", { student: r.studentName })}
      actions={[
        r.kind === "CLOSURE"
          ? { key: "record", label: t("portalRequests.actions.openRecord"), onSelect: () => onOpenRecord(r) }
          : { key: "approve", label: t("portalRequests.actions.approve"), onSelect: () => onApprove(r) },
        { key: "refuse", label: t("portalRequests.actions.refuse"), danger: true, onSelect: () => onRefuse(r) },
      ]}
    />
  );
}

const columns = (t: TFunction, a: Actions): Column<PortalRequest>[] => [
  {
    key: "student",
    label: t("portalRequests.columns.student"),
    render: (r) => (
      <PersonRow
        name={r.studentName}
        size="sm"
        title={
          <Link to={`/alunos/${r.studentId}`} className="inline-flex min-h-11 min-w-0 items-center break-words font-bold">
            {r.studentName}
          </Link>
        }
        secondary={r.unit}
      />
    ),
  },
  { key: "kind", label: t("portalRequests.columns.kind"), render: (r) => t(`portalRequests.kinds.${r.kind}`) },
  { key: "detail", label: t("portalRequests.columns.detail"), render: (r) => requestDetail(t, r) },
  { key: "date", label: t("portalRequests.columns.date"), render: (r) => formatDate(r.createdAt) },
  { key: "deadline", label: t("portalRequests.columns.deadline"), render: (r) => requestDeadline(t, r) },
  { key: "actions", label: t("portalRequests.columns.actions"), hideLabel: true, render: (r) => <RowActions r={r} {...a} /> },
];

const card = (t: TFunction, a: Actions, select: (r: PortalRequest) => ReactNode) => (r: PortalRequest) => (
  <RowCard
    lead={
      <>
        {select(r)}
        <PersonAvatar name={r.studentName} size="sm" />
      </>
    }
    title={
      <Link to={`/alunos/${r.studentId}`} className="inline-flex min-h-11 items-center break-words font-bold">
        {r.studentName}
      </Link>
    }
    meta={
      <>
        <span>{r.unit}</span>
        <span>{t(`portalRequests.kinds.${r.kind}`)}</span>
        <span className="break-words">{requestDetail(t, r)}</span>
        <span>{t("portalRequests.cardDate", { date: formatDate(r.createdAt) })}</span>
        <span>{requestDeadline(t, r)}</span>
        <RowActions r={r} {...a} />
      </>
    }
  />
);

const kindQuick = (t: TFunction, { get, set, counts }: { get: (k: string) => string; set: (k: string, v: string) => void; counts?: Record<string, number> }): QuickFilter => ({
  label: t("portalRequests.filters.kind"),
  value: get("kind"),
  defaultId: "",
  options: [{ id: "", name: t("portalRequests.filters.all"), count: counts?.total }, ...REQUEST_KINDS.map((k) => ({ id: k, name: t(`portalRequests.kinds.${k}`), count: counts?.[k] }))],
  onChange: (id) => set("kind", id),
  onClear: () => set("kind", ""),
});

function useSections(showUnit: boolean): FilterSection[] {
  const { t } = useTranslation();
  const units = useReachableUnits();
  return showUnit ? [{ key: "unitId", label: t("portalRequests.filters.unit"), options: units }] : [];
}

function Content() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [refusing, setRefusing] = useState<PortalRequest>();
  const [approved, setApproved] = useState<PortalRequest>();
  const [version, setVersion] = useState(0);
  const { unitId, all: allUnits } = useSelectedUnit();
  const sections = useSections(allUnits);
  // Nova identidade refaz a consulta depois de uma decisão, sem piscar a lista (o resultado anterior segue à vista).
  const fetchPage = useCallback(
    (q: Query) => {
      void version;
      return fetchPortalRequests(q, unitId);
    },
    [version, unitId],
  );
  // Issue 799: recusa em lote. A lista só abre nos pedidos abertos, para quem já pode decidir cada um.
  const selection = useRowSelection<PortalRequest>(unitId);
  const [refusingMany, setRefusingMany] = useState(false);
  const select = (r: PortalRequest) => (
    <RowSelect label={t("portalRequests.batch.selectOne", { student: r.studentName, kind: t(`portalRequests.kinds.${r.kind}`) })} checked={selection.has(r.id)} onToggle={() => selection.toggle(r)} />
  );
  const selectionBar = () => (
    <SelectionBar count={selection.count} tooMany={selection.tooMany ? t("query.tooMany") : undefined} onClear={selection.clear}>
      <Button writes type="button" variant="dangerSolid" className="min-h-11" disabled={selection.tooMany} onClick={() => setRefusingMany(true)}>
        {t("portalRequests.refuse.submit")}
      </Button>
    </SelectionBar>
  );
  // RF-MAT-04, RN-MAT-16, RNF-52: Aprovar abre direto a janela do tipo (confirmação ou matrícula preenchida); o pedido só fica Aprovado quando a mudança é aplicada.
  const actions: Actions = { onApprove: setApproved, onRefuse: setRefusing, onOpenRecord: (r) => void navigate(`/alunos/${r.studentId}`) };
  return (
    <div className="flex flex-col gap-4">
      <ListPage
        cacheKey="portal-requests"
        search={false}
        header={({ counts }) => (
          <>
            <PageHeader title={t("portalRequests.title")} />
            <ListTabs label={t("portalRequests.tabs.label")} tabs={[{ id: "requests", label: t("portalRequests.tabs.requests"), count: counts?.total }]} active="requests" onSelect={() => undefined} />
          </>
        )}
        columns={columns(t, actions)}
        cards={card(t, actions, select)}
        selectable
        selected={selection.keys}
        onSelectionChange={selection.select}
        selectionBar={selectionBar}
        fetchPage={fetchPage}
        rowKey={(r) => r.id}
        onRowClick={(r) => void navigate(`/alunos/${r.studentId}`)}
        filterKeys={["kind", "unitId"]}
        sections={sections}
        period
        quick={(p) => kindQuick(t, p)}
        texts={{ emptyTitle: t("portalRequests.emptyTitle"), emptyText: t("portalRequests.emptyText") }}
      />
      {refusing && (
        <RefuseRequestDialog
          request={refusing}
          onClose={() => setRefusing(undefined)}
          onDone={() => {
            selection.clear();
            setVersion((n) => n + 1);
          }}
        />
      )}
      {refusingMany && (
        <BatchRefuseDialog
          requests={selection.rows}
          onClose={() => setRefusingMany(false)}
          onDone={() => {
            selection.clear();
            setVersion((n) => n + 1);
          }}
        />
      )}
      {approved && <ApprovedFlow request={approved} onClose={() => setApproved(undefined)} onDone={() => setVersion((n) => n + 1)} />}
    </div>
  );
}

// RF-MAT-04: lista de pedidos do portal com Aprovar e Recusar; a barreira de dados é o servidor (403 vira "sem permissão" na própria lista).
export function PortalRequestsPage() {
  return <Content />;
}
