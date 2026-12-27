import { useCallback } from "react";
import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate } from "react-router";
import type { TFunction } from "i18next";
import { RowCard } from "@/components/query/RowCard";
import { ListPage } from "@/components/query/ListPage";
import { type Query } from "@/components/query/QueryPage";
import type { Column } from "@/components/query/DataTable";
import { Person } from "@/components/ui/avatar";
import { ModalityDot } from "@/components/ui/modality-dot";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { usePermissions } from "@/features/permissions/usePermissions";
import { useSelectedUnit } from "@/features/units/UnitScopeProvider";
import { scheduleText } from "./classText";
import { classQuick, useClassSections } from "./ClassFilters";
import { fetchClasses, type TrainingClass } from "./useClasses";
import { PageHeader } from "@/components/ui/page-header";
import { hrefOf } from "@/routes";

// RN-TUR-02: acima da capacidade vira selo âmbar na mesma célula; sem capacidade, "14 · sem limite".
function StudentsCell({ r, compact }: { r: TrainingClass; compact?: boolean }) {
  const { t } = useTranslation();
  const text =
    r.capacity === null
      ? t(compact ? "classes.cardNoCap" : "classes.studentsNoCap", { count: r.activeStudents })
      : t(compact ? "classes.cardStudents" : "classes.students", { count: r.activeStudents, capacity: r.capacity });
  return (
    <span className="flex flex-wrap items-center gap-2">
      {text}
      {r.overCapacity && r.capacity !== null && <Badge tone="warn">{t("classes.over", { count: r.activeStudents, capacity: r.capacity })}</Badge>}
    </span>
  );
}

// RN-PRO-05: o nome de quem saiu fica, com o selo ao lado.
const withoutHead = (t: TFunction, r: TrainingClass) => r.withoutActiveHead && <Badge tone="warn">{t("classes.withoutActiveHead")}</Badge>;

const teacherCell = (t: TFunction, r: TrainingClass) => (
  <span className="flex flex-wrap items-center gap-2">
    <Person name={r.head.name} size="sm" secondary={r.assistants.length > 0 ? t("classes.assistants", { names: r.assistants.map((a) => a.name).join(", ") }) : undefined} />
    {withoutHead(t, r)}
  </span>
);

const columns = (t: TFunction, search: string): Column<TrainingClass>[] => [
  {
    key: "name",
    label: t("classes.columns.name"),
    sortable: true,
    render: (r) => (
      <Link to={`/turmas/${r.id}${search}`} className="inline-flex min-h-11 min-w-0 items-center break-words font-bold">
        {r.name}
      </Link>
    ),
  },
  { key: "modality", label: t("classes.columns.modality"), render: (r) => <ModalityDot name={r.modality.name} /> },
  { key: "ageRange", label: t("classes.columns.ageRange"), render: (r) => r.ageRange?.name ?? t("classes.none") },
  { key: "schedule", label: t("classes.columns.schedule"), render: (r) => scheduleText(t, r.schedule) },
  { key: "head", label: t("classes.columns.head"), render: (r) => teacherCell(t, r) },
  { key: "students", label: t("classes.columns.students"), render: (r) => <StudentsCell r={r} /> },
  { key: "status", label: t("classes.columns.status"), render: (r) => <StatusBadge status={r.status} label={t(`classes.statuses.${r.status}`)} /> },
];

const card = (t: TFunction, search: string) => (r: TrainingClass) => (
  <RowCard
    title={r.name}
    meta={
      <>
        <ModalityDot name={r.modality.name} />
        <span>{t("classes.cardLine", { days: scheduleText(t, r.schedule), teacher: r.head.name })}</span>
        <span className="empty:hidden">{withoutHead(t, r)}</span>
        <StudentsCell r={r} compact />
      </>
    }
    badge={r.status === "INACTIVE" ? <StatusBadge status={r.status} label={t(`classes.statuses.${r.status}`)} /> : undefined}
    action={
      <Button asChild variant="secondary">
        <Link to={`/turmas/${r.id}${search}`} aria-label={t("classes.viewAria", { name: r.name })}>
          {t("query.viewRow")}
        </Link>
      </Button>
    }
  />
);

function Content() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { search } = useLocation();
  const sections = useClassSections();
  const { permissions } = usePermissions();
  const canManage = !!permissions && permissions.CLASSES_MANAGE !== "NONE";
  // A unidade vem da barra (D2): "todas" não filtra. A identidade de fetchPage muda só quando a unidade muda.
  const { unitId } = useSelectedUnit();
  const fetchPage = useCallback((q: Query) => fetchClasses(q, unitId), [unitId]);
  const header = () => <PageHeader title={t("classes.title")} />;
  const newClass = (
    <Button asChild className="min-h-11">
      <Link to={hrefOf("classNew") + search} aria-label={t("classes.newButtonLabel")}>
        <Plus aria-hidden="true" />
        {t("classes.newButton")}
      </Link>
    </Button>
  );
  return (
    <div className="flex flex-col gap-4">
      <ListPage
        cacheKey="classes"
        header={header}
        searchPlaceholder={t("classes.search")}
        columns={columns(t, search)}
        cards={card(t, search)}
        fetchPage={fetchPage}
        rowKey={(r) => r.id}
        onRowClick={(r) => void navigate({ pathname: `/turmas/${r.id}`, search })}
        rowClassName={(r) => (r.status === "INACTIVE" ? "text-muted-foreground" : undefined)}
        filterKeys={["modalityId", "teacherId", "ageRangeId", "weekday", "status", "withoutActiveHead"]}
        sections={sections}
        quick={(p) => classQuick(t, p)}
        primaryAction={canManage ? newClass : undefined}
      />
    </div>
  );
}

// RF-TUR-01 e RF-TUR-03: lista de turmas com "Nova turma" (tela); a ficha é tela irmã (RNF-59). A barreira de dados é o servidor (403 vira "sem permissão" na própria lista).
export const ClassesPage = Content;
