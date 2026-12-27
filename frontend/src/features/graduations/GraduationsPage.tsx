import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router";
import { Plus, Users } from "lucide-react";
import { ListPage } from "@/components/query/ListPage";
import type { Page, Query } from "@/components/query/QueryPage";
import type { Column } from "@/components/query/DataTable";
import { csv, type FilterSection } from "@/components/query/FilterMenu";
import { ListSummary } from "@/components/query/ListSummary";
import { RowCard } from "@/components/query/RowCard";
import { Button } from "@/components/ui/button";
import { GraduationBelt } from "@/components/ui/graduation-belt";
import { PageHeader } from "@/components/ui/page-header";
import { PersonAvatar, PersonRow } from "@/components/ui/person-row";
import { usePermissions } from "@/features/permissions/usePermissions";
import { ALL, useUnitScope } from "@/features/units/UnitScopeProvider";
import { formatDate } from "@/lib/format";
import { useApiQuery } from "@/lib/useApiQuery";
import { hrefOf } from "@/routes";
import { RegisterGraduationDialog } from "./RegisterGraduationDialog";
import { fetchGraduations, type Belt, type GraduationOptions, type GraduationRow } from "./useGraduations";

// RF-GRA-01 e RF-GRA-02: graduações registradas e "Registrar graduação". A barreira de dados é o servidor (403 vira "sem permissão" na própria lista).
export function GraduationsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const scope = useUnitScope();
  const all = !scope.selected || scope.selected === ALL;
  const unitId = all ? undefined : (scope.selected ?? undefined);
  const options = useApiQuery<GraduationOptions>(`/graduations/options${unitId ? `?unitId=${unitId}` : ""}`).data;
  const fetchPage = useCallback((q: Query) => fetchGraduations(q, unitId), [unitId]);
  const record = (r: GraduationRow) => hrefOf("studentRecord", { id: r.student.id });
  const open = (r: GraduationRow) => void navigate(record(r));
  const { permissions } = usePermissions();
  const [registering, setRegistering] = useState(false);
  const [version, setVersion] = useState(0);
  const registerButton = permissions?.GRADUATION === "FULL" && (
    <>
      <Button writes variant="outline" className="min-h-11" onClick={() => void navigate(hrefOf("graduationBatch"))}>
        <Users aria-hidden="true" />
        {t("graduationBatch.open")}
      </Button>
      <Button writes className="min-h-11" onClick={() => setRegistering(true)}>
        <Plus aria-hidden="true" />
        {t("graduationList.register.open")}
      </Button>
    </>
  );

  const sections = (get: (k: string) => string): FilterSection[] => {
    const modalities = options?.modalities ?? [];
    const chosen = csv(get("modalityId"));
    const shown = chosen.length ? modalities.filter((m) => chosen.includes(m.id)) : modalities;
    return [
      { key: "modalityId", label: t("graduationList.filters.modality"), options: modalities, clears: ["levelId"] },
      { key: "classId", label: t("graduationList.filters.class"), options: options?.classes ?? [] },
      // Níveis de modalidades diferentes repetem o nome ("Azul"): com mais de uma, o nome da modalidade vai junto.
      {
        key: "levelId",
        label: t("graduationList.filters.level"),
        options: shown.flatMap((m) => m.levels.map((l) => ({ id: l.id, name: shown.length > 1 ? `${l.name} (${m.name})` : l.name }))),
      },
    ];
  };

  const belt = (b: Belt | null) =>
    b ? <GraduationBelt {...b} label={b.degree ? t("graduationList.belt", { level: b.name, count: b.degree }) : b.name} /> : "—";
  const day = (r: GraduationRow) => (r.achievedOn ? formatDate(r.achievedOn) : "");
  const columns: Column<GraduationRow>[] = [
    { key: "student", label: t("graduationList.columns.student"), render: (r) => (
      <Link to={record(r)} className="hover:underline">
        <PersonRow name={r.student.name} size="sm" />
      </Link>
    ) },
    ...(all ? [{ key: "unit", label: t("graduationList.columns.unit"), render: (r: GraduationRow) => r.unit?.name ?? "—" }] : []),
    { key: "modality", label: t("graduationList.columns.modality"), render: (r) => r.modality.name },
    { key: "class", label: t("graduationList.columns.class"), render: (r) => r.trainingClass?.name ?? "—" },
    { key: "previous", label: t("graduationList.columns.previous"), render: (r) => belt(r.previous) },
    { key: "current", label: t("graduationList.columns.current"), render: (r) => belt(r.current) },
    { key: "achievedOn", label: t("graduationList.columns.achievedOn"), render: (r) => day(r) || "—" },
    { key: "registeredBy", label: t("graduationList.columns.registeredBy"), render: (r) => r.registeredBy ?? "—" },
  ];

  const card = (r: GraduationRow) => (
    <RowCard
      lead={<PersonAvatar name={r.student.name} size="sm" />}
      title={
        <Link to={record(r)} className="inline-flex min-h-11 items-center hover:underline">
          {r.student.name}
        </Link>
      }
      meta={
        <>
          <span>{[r.modality.name, r.trainingClass?.name, all ? r.unit?.name : ""].filter(Boolean).join(" · ")}</span>
          <span className="flex flex-wrap items-center gap-2">
            {belt(r.previous)}
            <span aria-hidden="true">→</span>
            {belt(r.current)}
          </span>
          <span>{[day(r), r.registeredBy].filter(Boolean).join(" · ")}</span>
        </>
      }
    />
  );

  const summary = (page: Page<GraduationRow>) => (
    <ListSummary
      items={(["graduations", "degrees", "beltChanges"] as const).map((k) => ({ label: t(`graduationList.summary.${k}`), value: String(page.counts?.[k] ?? 0) }))}
    />
  );

  return (
    <div className="flex flex-col gap-4">
    <ListPage
      key={version}
      cacheKey="graduations"
      primaryAction={registerButton}
      emptyAction={registerButton}
      header={() => <PageHeader title={t("graduationList.title")} />}
      searchPlaceholder={t("graduationList.search")}
      columns={columns}
      cards={card}
      fetchPage={fetchPage}
      rowKey={(r) => r.id}
      onRowClick={open}
      filterKeys={["modalityId", "classId", "levelId"]}
      sections={sections}
      period
      summary={summary}
      texts={{ emptyTitle: t("graduationList.empty.title"), emptyText: t("graduationList.empty.text") }}
    />
      {registering && <RegisterGraduationDialog onClose={() => setRegistering(false)} onDone={() => setVersion((n) => n + 1)} />}
    </div>
  );
}
