import { ChartColumn, Plus } from "lucide-react";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, Outlet, useLocation, useNavigate } from "react-router";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { formatMoney } from "@/components/fields/masks";
import type { Column } from "@/components/query/DataTable";
import { ListPage } from "@/components/query/ListPage";
import { ListSummary } from "@/components/query/ListSummary";
import { type Page, type Query } from "@/components/query/QueryPage";
import { listSearch } from "@/components/query/useListTo";
import { RowCard } from "@/components/query/RowCard";
import { RowMenu, type RowAction } from "@/components/query/RowMenu";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { usePermissions } from "@/features/permissions/usePermissions";
import { useSelectedUnit } from "@/features/units/UnitScopeProvider";
import { ApiError } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { hrefOf } from "@/routes";
import { CancelPayableDialog } from "./CancelPayableDialog";
import { ConfirmAmountDialog } from "./ConfirmAmountDialog";
import { PayDialog } from "./PayDialog";
import { PayableDialog } from "./PayableDialog";
import { payableQuick, usePayableSections } from "./PayableFilters";
import { amountText, categoryName, payableActions, TONE_STATUS } from "./payableFormat";
import { UndoPaymentDialog } from "./UndoPaymentDialog";
import type { Payable } from "./types";
import { fetchPayables, stopRecurrence } from "./usePayables";
import { ActionError } from "@/components/errors/ActionError";

type Dialog = { kind: "pay" | "undo" | "confirm" | "edit" | "cancel" | "stop"; payable: Payable };

// RF-CPG-02: Financeiro › Contas a pagar. Abas com contagem do servidor, filtros por categoria e vencimento, total do filtro e ações da linha por estado (D6).
// Com "Todas as unidades" a lista só consulta (RNF-58): o menu da linha traz só "Ver Histórico", que abre a gaveta (rota-filha). A barreira de dados é o servidor.
function Content() {
  const { t } = useTranslation();
  const toast = useToast();
  const { permissions } = usePermissions();
  const { unitId, all } = useSelectedUnit();
  const { search } = useLocation();
  const navigate = useNavigate();
  const canWrite = !all && !!permissions && permissions.COLLECTIONS === "FULL";
  // RN-ACE-32: o Resumo do mês é faturamento; sem a liberação o botão não aparece (RNF-57).
  const canSeeRevenue = permissions?.REVENUE !== "NONE";
  const [dialog, setDialog] = useState<Dialog>();
  const [creating, setCreating] = useState(false);
  const [version, setVersion] = useState(0);
  const sections = usePayableSections();
  const fetchPage = useCallback((q: Query) => fetchPayables(q, unitId), [unitId]);
  const reload = () => setVersion((n) => n + 1);
  const close = () => setDialog(undefined);

  const create = canWrite && (
    <Button writes className="min-h-11" onClick={() => setCreating(true)} aria-label={t("payables.form.openLabel")}>
      <Plus aria-hidden="true" />
      {t("payables.form.open")}
    </Button>
  );

  const menu = (p: Payable) => {
    const a = payableActions(p);
    const pick = (kind: Dialog["kind"]) => () => setDialog({ kind, payable: p });
    const history = { key: "history", label: t("payables.actions.history"), onSelect: () => void navigate({ pathname: hrefOf("payablePanel", { id: p.id }), search: listSearch(search) }) };
    const actions: RowAction[] = !canWrite ? [history] : [
      ...(a.pay ? [{ key: "pay", label: t("payables.actions.pay"), onSelect: pick("pay") }] : []),
      ...(a.undo ? [{ key: "undo", label: t("payables.actions.undo"), onSelect: pick("undo") }] : []),
      ...(a.confirm ? [{ key: "confirm", label: t("payables.actions.confirm"), onSelect: pick("confirm") }] : []),
      ...(a.edit ? [{ key: "edit", label: t("payables.actions.edit"), onSelect: pick("edit") }] : []),
      history,
      ...(a.stop ? [{ key: "stop", label: t("payables.actions.stop"), onSelect: pick("stop") }] : []),
      ...(a.cancel ? [{ key: "cancel", label: t("payables.actions.cancel"), danger: true, onSelect: pick("cancel") }] : []),
    ];
    return <RowMenu always label={t("payables.actions.menuFor", { name: p.description })} actions={actions} />;
  };

  const amount = (p: Payable) => (
    <span className="flex flex-col items-end">
      <span>{amountText(t, p)}</span>
      {p.amountCents === null && p.referenceAmountCents !== null && <span className="text-xs text-muted-foreground">{t("payables.previous", { value: formatMoney(p.referenceAmountCents) })}</span>}
    </span>
  );
  const status = (p: Payable) => <StatusBadge status={TONE_STATUS[p.status]} label={t(`payables.statuses.${p.status}`)} />;
  const by = (p: Payable) => p.createdBy ?? t("format.system");

  const columns: Column<Payable>[] = [
    { key: "description", label: t("payables.columns.description"), render: (p) => <span className="break-words font-medium">{p.description}</span> },
    { key: "category", label: t("payables.columns.category"), render: (p) => categoryName(t, p) },
    ...(all ? [{ key: "unit", label: t("payables.columns.unit"), render: (p: Payable) => p.unitName }] : []),
    { key: "dueOn", label: t("payables.columns.dueOn"), render: (p) => formatDate(p.dueOn) },
    { key: "amount", label: t("payables.columns.amount"), numeric: true, render: amount },
    { key: "kind", label: t("payables.columns.kind"), render: (p) => t(`payables.kinds.${p.kind}`) },
    { key: "status", label: t("payables.columns.status"), render: status },
    { key: "createdBy", label: t("payables.columns.createdBy"), render: by },
    { key: "actions", label: t("payables.columns.actions"), hideLabel: true, render: menu },
  ];

  const card = (p: Payable) => (
    <RowCard
      title={p.description}
      meta={
        <>
          <span>{[categoryName(t, p), all ? p.unitName : ""].filter(Boolean).join(" · ")}</span>
          <span>{t("payables.cardDue", { date: formatDate(p.dueOn), kind: t(`payables.kinds.${p.kind}`) })}</span>
          <span>
            {amountText(t, p)}
            {p.amountCents === null && p.referenceAmountCents !== null && ` · ${t("payables.previous", { value: formatMoney(p.referenceAmountCents) })}`}
          </span>
          <span>{t("payables.cardBy", { name: by(p) })}</span>
        </>
      }
      badge={status(p)}
      action={menu(p)}
    />
  );

  // Totais acima da tabela (R5, D5): somam o filtro inteiro, não só a página.
  const summary = (page: Page<Payable>) => (
    <ListSummary
      items={[
        { label: t("payables.totals.count"), value: String(page.total) },
        { label: t("payables.totals.filter"), value: formatMoney(page.counts?.totalCents ?? 0) },
      ]}
    />
  );

  async function stop(p: Payable) {
    try {
      await stopRecurrence(p.id);
      toast.success(t("payables.stop.done"));
      reload();
    } catch (x) {
      toast.error(x instanceof ApiError && x.status === 409 ? t("payables.stop.conflict") : <ActionError plain error={x} />);
      reload();
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <ListPage
        cacheKey="payables"
        key={version}
        header={() => (
          <PageHeader
            title={t("payables.title")}
            actions={
              canSeeRevenue && (
                <Button asChild variant="outline" className="min-h-11">
                  <Link to={hrefOf("payablesSummary")} state={{ listSearch: listSearch(search) }}>
                    <ChartColumn aria-hidden="true" />
                    {t("payables.summary.open")}
                  </Link>
                </Button>
              )
            }
          />
        )}
        primaryAction={create || undefined}
        defaultFilters={{ view: "PAYABLE" }}
        tabKeys={["view"]}
        search={false}
        columns={columns}
        cards={card}
        fetchPage={fetchPage}
        rowKey={(p) => p.id}
        filterKeys={["view", "category"]}
        sections={sections}
        period
        quick={(p) => payableQuick(t, p)}
        summary={summary}
        errorTitle={t("payables.errorTitle")}
        errorText={t("payables.errorText")}
        texts={(get) => ({ emptyTitle: t(`payables.empty.${get("view") || "PAYABLE"}.title`), emptyText: t(`payables.empty.${get("view") || "PAYABLE"}.text`) })}
        emptyAction={create || undefined}
      />
      {creating && unitId && <PayableDialog unitId={unitId} onClose={() => setCreating(false)} onDone={reload} />}
      {dialog?.kind === "pay" && <PayDialog payable={dialog.payable} onClose={close} onDone={reload} />}
      {dialog?.kind === "undo" && <UndoPaymentDialog payable={dialog.payable} onClose={close} onDone={reload} />}
      {dialog?.kind === "confirm" && <ConfirmAmountDialog payable={dialog.payable} onClose={close} onDone={reload} />}
      {dialog?.kind === "edit" && <PayableDialog unitId={dialog.payable.unitId} payable={dialog.payable} onClose={close} onDone={reload} />}
      {dialog?.kind === "cancel" && <CancelPayableDialog payable={dialog.payable} onClose={close} onDone={reload} />}
      <ConfirmDialog
        open={dialog?.kind === "stop"}
        onOpenChange={(o) => !o && close()}
        title={t("payables.stop.title")}
        summary={t("payables.stop.summary", { name: dialog?.payable.description })}
        confirmLabel={t("payables.stop.yes")}
        onConfirm={() => stop(dialog!.payable)}
      />
      <Outlet />
    </div>
  );
}

export function PayablesPage() {
  return <Content />;
}
