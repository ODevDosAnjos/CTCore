import { useCallback, useState } from "react";
import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Outlet, useLocation, useNavigate } from "react-router";
import { listSearch } from "@/components/query/useListTo";
import { formatMoney } from "@/components/fields/masks";
import { ListPage } from "@/components/query/ListPage";
import { type Query } from "@/components/query/QueryPage";
import type { Column } from "@/components/query/DataTable";
import { RowCard } from "@/components/query/RowCard";
import { RowMenu } from "@/components/query/RowMenu";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { ModalityDot } from "@/components/ui/modality-dot";
import { PageHeader } from "@/components/ui/page-header";
import { usePermissions } from "@/features/permissions/usePermissions";
import { ALL, useUnitScope } from "@/features/units/UnitScopeProvider";
import { DeactivatePlanDialog } from "./DeactivatePlanDialog";
import { usePlanSections } from "./PlanFilters";
import { PlanFormDialog } from "./PlanFormDialog";
import type { PlansOutlet } from "./PlanInspectDrawer";
import { fetchPlans, usePlanOptions, type PlanRow } from "./usePlans";

// RF-PLA-01, RF-PLA-02, RF-PLA-03, RN-PLA-06: só planos (ativos e desativados), com um só "Novo plano"; editar, desativar e reativar.
// A barreira de dados é o servidor (403 vira "sem permissão" na tabela).
function Content() {
  const { t } = useTranslation();
  const toast = useToast();
  const navigate = useNavigate();
  const { search } = useLocation();
  const scope = useUnitScope();
  const { permissions } = usePermissions();
  const canManage = !!permissions && permissions.PLANS !== "NONE";
  const all = !scope.selected || scope.selected === ALL;
  const unitId = all ? null : scope.selected;
  const options = usePlanOptions(true);
  const crossUnit = options.options?.crossUnitTraining === "plan";
  const sections = usePlanSections(crossUnit);
  const [editing, setEditing] = useState<PlanRow | "new" | null>(null);
  const [deactivating, setDeactivating] = useState<PlanRow | null>(null);
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((n) => n + 1);
  const fetchPage = useCallback((q: Query) => fetchPlans(q, unitId ?? undefined), [unitId]);
  const open = (p: PlanRow) => (p.status === "INACTIVE" ? void navigate({ pathname: `/planos/${p.id}`, search: listSearch(search) }) : setEditing(p));
  const frequency = (p: PlanRow) => (p.weeklyFrequency === null ? t("plans.table.free") : t("plans.table.perWeek", { count: p.weeklyFrequency }));
  const newButton = () =>
    canManage && (
      <Button writes className="min-h-11" onClick={() => setEditing("new")} aria-label={t("plans.newButtonLabel")}>
        <Plus aria-hidden="true" />
        {t("plans.newButton")}
      </Button>
    );

  const columns: Column<PlanRow>[] = [
    { key: "modality", label: t("plans.table.columns.modality"), render: (r) => <ModalityDot name={r.modality.name} /> },
    {
      key: "name",
      label: t("plans.table.columns.name"),
      render: (r) => (
        <span className="min-w-0 break-words font-medium">{r.name}</span>
      ),
    },
    ...(all ? [{ key: "unit", label: t("plans.table.columns.unit"), render: (r: PlanRow) => r.unit.name }] : []),
    { key: "ageRange", label: t("plans.table.columns.ageRange"), render: (r) => r.ageRange?.name ?? t("plans.table.noAgeRange") },
    { key: "value", label: t("plans.table.columns.value"), numeric: true, render: (r) => formatMoney(r.valueCents) },
    { key: "frequency", label: t("plans.table.columns.frequency"), align: "center", render: frequency },
    { key: "students", label: t("plans.table.columns.students"), align: "center", render: (r) => r.studentsUsing },
    ...(crossUnit
      ? [
          {
            key: "otherUnits",
            label: t("plans.table.columns.otherUnits"),
            render: (r: PlanRow) => <Badge tone={r.validOtherUnits ? "info" : "neutral"}>{t(r.validOtherUnits ? "plans.table.otherYes" : "plans.table.otherNo")}</Badge>,
          },
        ]
      : []),
    { key: "status", label: t("plans.table.columns.status"), render: (r) => <StatusBadge status={r.status} label={t(`plans.table.statuses.${r.status}`)} /> },
    ...(canManage
      ? [
          {
            key: "actions",
            label: t("plans.table.columns.actions"),
            hideLabel: true,
            render: (r: PlanRow) => (
              <RowMenu
                always
                label={t("plans.table.menuFor", { name: r.name })}
                actions={[
                  { key: "edit", label: t("plans.table.edit"), onSelect: () => open(r) },
                  ...(r.status === "ACTIVE" ? [{ key: "deactivate", label: t("plans.table.deactivate"), danger: true, onSelect: () => setDeactivating(r) }] : []),
                ]}
              />
            ),
          },
        ]
      : []),
  ];

  const card = (r: PlanRow) => {
    const students = t("plans.table.students", { count: r.studentsUsing });
    const body = (
      <RowCard
        lead={<ModalityDot className="min-h-11 text-sm" name={r.modality.name} />}
        title={r.name}
        meta={<span>{t("plans.table.cardMeta", { frequency: frequency(r), students, ageRange: r.ageRange?.name ?? t("plans.table.noAgeRange") })}</span>}
        badge={r.status === "INACTIVE" ? <StatusBadge status={r.status} label={t("plans.table.statuses.INACTIVE")} /> : undefined}
        action={<span className="font-medium tabular-nums">{formatMoney(r.valueCents)}</span>}
      />
    );
    if (!canManage) return body;
    return (
      <button type="button" className="block w-full text-left" onClick={() => open(r)}>
        <span className="sr-only">{t("plans.table.editFor", { name: r.name })}</span>
        {body}
      </button>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <ListPage
        cacheKey="plans"
        key={version}
        header={() => <PageHeader title={t("plans.title")} />}
        primaryAction={newButton()}
        searchPlaceholder={t("plans.search")}
        columns={columns}
        cards={card}
        fetchPage={fetchPage}
        rowKey={(r) => r.id}
        onRowClick={(r) => {
          if (canManage) open(r);
        }}
        rowClassName={(r) => (r.status === "INACTIVE" ? "text-muted-foreground" : undefined)}
        filterKeys={crossUnit ? ["modalityId", "validOtherUnits"] : ["modalityId"]}
        sections={sections}
        texts={{ emptyTitle: t("plans.table.emptyTitle"), emptyText: t("plans.table.emptyText") }}
      />
      <PlanFormDialog
        open={editing !== null}
        plan={editing && editing !== "new" ? editing : undefined}
        onClose={() => setEditing(null)}
        onSaved={() => {
          toast.success(t(editing === "new" ? "plans.form.created" : "plans.form.saved"));
          reload();
        }}
        onDeactivate={(p) => {
          setEditing(null);
          setDeactivating(p);
        }}
      />
      <DeactivatePlanDialog plan={deactivating} onClose={() => setDeactivating(null)} onDone={() => {
        toast.success(t("plans.deactivateDialog.done"));
        reload();
      }} />
      <Outlet context={{ reload, showOtherUnits: crossUnit } satisfies PlansOutlet} />
    </div>
  );
}

export function PlansPage() {
  return <Content />;
}
