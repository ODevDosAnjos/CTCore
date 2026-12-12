import { Plus } from "lucide-react";
import { reasonLabel } from "@/features/reasons/reasonLabel";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { ListPage } from "@/components/query/ListPage";
import { type Query } from "@/components/query/QueryPage";
import type { Column } from "@/components/query/DataTable";
import { RowCard } from "@/components/query/RowCard";
import { useBelowSm } from "@/components/query/useBelowSm";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { PersonAvatar, PersonRow } from "@/components/ui/person-row";
import { usePermissions } from "@/features/permissions/usePermissions";
import { ALL, useUnitScope } from "@/features/units/UnitScopeProvider";
import { formatDate } from "@/lib/format";
import { BenefitTabs, useBenefitSections } from "./BenefitFilters";
import { untilMonth, valueText } from "./benefitFormat";
import { EditBenefitDialog } from "./EditBenefitDialog";
import { GrantBenefitDialog } from "./GrantBenefitDialog";
import { fetchBenefits, type BenefitRow } from "./useBenefits";

// "até 12/2026", "sem validade" ou, no vencido, "venceu 30/09".
function validity(t: TFunction, r: BenefitRow) {
  if (!r.validUntil) return t("benefits.noDeadline");
  if (r.status === "EXPIRED") return t("benefits.expiredOn", { date: formatDate(r.validUntil).slice(0, 5) });
  return t("benefits.until", { month: untilMonth(r.validUntil) });
}


// RF-BEN-01, RF-BEN-02, RF-BEN-03: abas por situação, tabela de benefícios, "Conceder benefício" e "Editar" (o encerramento fica dentro da edição). A barreira de dados é o servidor.
function Content() {
  const { t } = useTranslation();
  const narrow = useBelowSm();
  const { permissions } = usePermissions();
  const canGrant = !!permissions && permissions.BENEFITS !== "NONE";
  const scope = useUnitScope();
  const all = !scope.selected || scope.selected === ALL;
  const unitId = all ? undefined : (scope.selected ?? undefined);
  const [granting, setGranting] = useState(false);
  const [editing, setEditing] = useState<BenefitRow>();
  const [version, setVersion] = useState(0);
  const fetchPage = useCallback((q: Query) => fetchBenefits(q, unitId), [unitId]);
  const reload = () => setVersion((n) => n + 1);
  const sections = useBenefitSections();

  const grantButton = (full = false) =>
    canGrant && (
      <Button className={full ? "min-h-11 w-full" : "min-h-11"} onClick={() => setGranting(true)} aria-label={t("benefits.grant.buttonLabel")}>
        <Plus aria-hidden="true" />
        {t("benefits.grant.button")}
      </Button>
    );
  // D7: ativo e vencido (não encerrados) têm "Editar"; o encerrado não tem ação.
  const editButton = (r: BenefitRow) =>
    canGrant && r.status !== "ENDED" ? (
      <Button type="button" variant="ghost" className="min-h-11 px-2 font-medium" aria-label={t("benefits.edit.buttonFor", { name: r.student.name })} onClick={() => setEditing(r)}>
        {t("benefits.edit.button")}
      </Button>
    ) : null;
  const status = (r: BenefitRow) => <span className="rounded-md border px-2 py-0.5 text-sm">{t(`benefits.statuses.${r.status}`)}</span>;

  const columns: Column<BenefitRow>[] = [
    { key: "student", label: t("benefits.columns.student"), render: (r) => <PersonRow name={r.student.name} size="sm" /> },
    // D6: a unidade só aparece em "Todas as unidades".
    ...(all ? [{ key: "unit", label: t("benefits.columns.unit"), render: (r: BenefitRow) => r.unit.name }] : []),
    { key: "modality", label: t("benefits.columns.modality"), render: (r) => r.modality.name },
    { key: "plan", label: t("benefits.columns.plan"), render: (r) => r.plan.name },
    { key: "type", label: t("benefits.columns.type"), render: (r) => t(`benefits.types.${r.type}`) },
    { key: "value", label: t("benefits.columns.value"), render: (r) => valueText(r) },
    { key: "reason", label: t("benefits.columns.reason"), render: (r) => <span className="break-words">{reasonLabel(t, r.reason, r.reasonText)}</span> },
    { key: "grantedBy", label: t("benefits.columns.grantedBy"), render: (r) => r.grantedBy ?? "—" },
    { key: "validUntil", label: t("benefits.columns.validUntil"), render: (r) => validity(t, r) },
    { key: "status", label: t("benefits.columns.status"), render: status },
    ...(canGrant ? [{ key: "actions", label: t("benefits.columns.actions"), hideLabel: true, render: editButton }] : []),
  ];

  const card = (r: BenefitRow) => (
    <RowCard
      lead={<PersonAvatar name={r.student.name} size="sm" />}
      title={r.student.name}
      meta={
        <>
          <span>{[r.modality.name, all ? r.unit.name : ""].filter(Boolean).join(" · ")}</span>
          <span>{r.plan.name}</span>
          <span>
            {t(`benefits.types.${r.type}`)} {valueText(r)}
          </span>
          <span>{validity(t, r)}</span>
        </>
      }
      badge={status(r)}
      action={editButton(r)}
    />
  );

  return (
    <div className="flex flex-col gap-4">
      <ListPage
        cacheKey="benefits"
        key={version}
        header={() => <PageHeader title={t("benefits.title")} actions={!narrow && grantButton()} />}
        defaultFilters={{ view: "ACTIVE" }}
        tabKeys={["view"]}
        searchPlaceholder={t("benefits.search")}
        columns={columns}
        cards={card}
        fetchPage={fetchPage}
        rowKey={(r) => r.id}
        filterKeys={["view", "type", "modalityId"]}
        sections={sections}
        period
        tabs={(p) => <BenefitTabs get={p.get} set={p.set} counts={p.counts} />}
        texts={(get) => ({ emptyTitle: t(`benefits.empty.${get("view")}.title`), emptyText: t(`benefits.empty.${get("view")}.text`) })}
        emptyAction={grantButton()}
      />
      {narrow && grantButton(true)}
      {granting && <GrantBenefitDialog onClose={() => setGranting(false)} onDone={reload} />}
      {editing && <EditBenefitDialog benefit={editing} onClose={() => setEditing(undefined)} onDone={reload} />}
    </div>
  );
}

export function BenefitsPage() {
  return <Content />;
}
