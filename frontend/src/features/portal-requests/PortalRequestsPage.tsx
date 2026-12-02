import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router";
import type { TFunction } from "i18next";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import type { Column } from "@/components/query/DataTable";
import { ListPage } from "@/components/query/ListPage";
import type { FilterSection } from "@/components/query/FilterMenu";
import { type Query } from "@/components/query/QueryPage";
import { RowCard } from "@/components/query/RowCard";
import { RowMenu } from "@/components/query/RowMenu";
import { Badge } from "@/components/ui/badge";
import { ComingSoon } from "@/components/ui/coming-soon";
import { PageHeader } from "@/components/ui/page-header";
import { PersonAvatar, PersonRow } from "@/components/ui/person-row";
import { QuickFilters } from "@/components/ui/quick-filters";
import { useToast } from "@/components/ui/toast";
import { useSelectedUnit } from "@/features/units/UnitScopeProvider";
import { formatDate } from "@/lib/format";
import { RefuseRequestDialog } from "./RefuseRequestDialog";
import { requestDeadline, requestDetail } from "./RequestSummary";
import { REQUEST_KINDS, type PortalRequest } from "./types";
import { approveRequest, fetchPortalRequests, useReachableUnits } from "./usePortalRequests";

// D6: Aprovar marca o pedido e oferece o fluxo da gestão já preenchido; a matrícula só muda quando a gestão conclui o fluxo.
export function flowOf(r: PortalRequest): string {
  if (r.kind === "NEW_MODALITY") return `/alunos/nova-matricula?aluno=${r.studentId}&unidade=${r.targetUnitId}&modalidade=${r.targetModalityId}`;
  return `/alunos/${r.studentId}?pedido=${r.id}`;
}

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

const card = (t: TFunction, a: Actions) => (r: PortalRequest) => (
  <RowCard
    lead={<PersonAvatar name={r.studentName} size="sm" />}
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

function KindTabs({ get, set, counts }: { get: (k: string) => string; set: (k: string, v: string) => void; counts?: Record<string, number> }) {
  const { t } = useTranslation();
  return (
    <div className="order-first min-w-0 max-w-full">
      <QuickFilters
        className="flex-nowrap overflow-x-auto sm:flex-wrap"
        value={get("kind")}
        onChange={(k) => set("kind", k)}
        options={[{ key: "", label: t("portalRequests.filters.all"), count: counts?.total }, ...REQUEST_KINDS.map((k) => ({ key: k, label: t(`portalRequests.kinds.${k}`), count: counts?.[k] }))]}
      />
    </div>
  );
}

function useSections(showUnit: boolean): FilterSection[] {
  const { t } = useTranslation();
  const units = useReachableUnits();
  return showUnit ? [{ key: "unitId", label: t("portalRequests.filters.unit"), options: units }] : [];
}

// Barra de abas do canvas: "Pedidos do portal N" é a tela; "Aguardando aprovação" é de sprint futura (Em breve, sem rota).
function TabBar({ total }: { total?: number }) {
  const { t } = useTranslation();
  return (
    <nav aria-label={t("portalRequests.tabs.label")} className="flex flex-wrap items-center gap-4 border-b border-divider">
      <span aria-current="page" className="-mb-px inline-flex min-h-11 items-center gap-2 border-b-2 border-brand px-1 text-sm font-medium">
        {t("portalRequests.tabs.requests")}
        {total !== undefined && <Badge tone="neutral">{total}</Badge>}
      </span>
      <ComingSoon variant="tab" label={t("portalRequests.tabs.pending")} className="border-0 px-1" />
    </nav>
  );
}

function Content() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [refusing, setRefusing] = useState<PortalRequest>();
  const [approved, setApproved] = useState<PortalRequest>();
  const toast = useToast();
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
  // RNF-52: aprovar marca o pedido e a pessoa continua na lista, com o aviso; o fluxo já preenchido é oferecido numa janela sobre a lista.
  const approve = async (r: PortalRequest) => {
    try {
      const done = await approveRequest(r.id, "");
      toast.success(t("portalRequests.approved"));
      setApproved(done);
    } catch (e) {
      const status = (e as { status?: number }).status;
      toast.error(t(`portalRequests.errors.${status === 403 || status === 404 || status === 409 ? status : "generic"}`));
    }
    setVersion((n) => n + 1);
  };
  const actions: Actions = { onApprove: (r) => void approve(r), onRefuse: setRefusing, onOpenRecord: (r) => void navigate(`/alunos/${r.studentId}`) };
  return (
    <div className="flex flex-col gap-4">
      <ListPage
        search={false}
        header={({ counts }) => (
          <>
            <PageHeader title={t("portalRequests.title")} />
            <TabBar total={counts?.total} />
          </>
        )}
        columns={columns(t, actions)}
        cards={card(t, actions)}
        fetchPage={fetchPage}
        rowKey={(r) => r.id}
        onRowClick={(r) => void navigate(`/alunos/${r.studentId}`)}
        filterKeys={["kind", "unitId"]}
        sections={sections}
        period
        tabs={(p) => <KindTabs get={p.get} set={p.set} counts={p.counts} />}
        texts={{ emptyTitle: t("portalRequests.emptyTitle"), emptyText: t("portalRequests.emptyText") }}
      />
      {refusing && <RefuseRequestDialog request={refusing} onClose={() => setRefusing(undefined)} onDone={() => setVersion((n) => n + 1)} />}
      <ConfirmDialog
        open={!!approved}
        onOpenChange={(o) => !o && setApproved(undefined)}
        title={t("portalRequests.approvedDialog.title")}
        summary={t("portalRequests.approvedDialog.summary", { student: approved?.studentName ?? "" })}
        confirmLabel={t("portalRequests.approvedDialog.open")}
        cancelLabel={t("portalRequests.approvedDialog.stay")}
        onConfirm={() => {
          if (approved) void navigate(flowOf(approved));
        }}
      />
    </div>
  );
}

// RF-MAT-04: lista de pedidos do portal com Aprovar e Recusar; a barreira de dados é o servidor (403 vira "sem permissão" na própria lista).
export function PortalRequestsPage() {
  return <Content />;
}
