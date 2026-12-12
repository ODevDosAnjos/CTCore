import { MessageCircle } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { Section } from "@/components/Card";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ModalityDot } from "@/components/ui/modality-dot";
import { PageHeader } from "@/components/ui/page-header";
import { Stat } from "@/components/ui/stat";
import { AnnounceLessonDialog, type LessonNotice } from "@/features/announcements/AnnounceLessonDialog";
import { useSession } from "@/features/auth/SessionProvider";
import { usePermissions } from "@/features/permissions/usePermissions";
import { BirthdaysCard } from "@/features/students/BirthdaysCard";
import { useResource } from "@/features/students/useStudentRecord";
import { useSelectedUnit, useUnitScope } from "@/features/units/UnitScopeProvider";
import { DEFAULT_TZ, formatCurrency } from "@/lib/format";
import { hrefOf } from "@/routes";

// Espelha AdministratorHome do OpenAPI (RF-INI-02); valores em centavos.
interface Ref {
  id: string;
  name: string;
}
export interface AdministratorHomeLesson {
  id: string;
  date: string;
  startsAt: string;
  endsAt: string;
  cancelled: boolean;
  class: Ref | null;
  title: string | null;
  unit: Ref;
  modality: Ref;
  teacher: Ref;
  activeStudents: number;
  hasGroup: boolean;
}
export interface AdministratorHomeData {
  activeStudents: number;
  receivedCents: number;
  overdueCents: number;
  overdueCount: number;
  units: Ref[];
  lessonsToday: AdministratorHomeLesson[];
}

const LINK = "underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

// Mesmo comunicado do painel da aula: turma com grupo, ou a unidade na avulsa; tipo pelo estado da aula.
const noticeOf = (l: AdministratorHomeLesson): LessonNotice => ({
  target: l.class ? { kind: "CLASS", classId: l.class.id, name: l.class.name, hasGroup: l.hasGroup } : { kind: "UNIT", unitId: l.unit.id, name: l.unit.name },
  date: l.date,
  time: l.startsAt,
  cancelled: l.cancelled,
  type: l.cancelled ? "CANCELED_CLASS" : l.class ? "GENERAL" : "EXTRA_CLASS",
});

// RF-INI-02: Início do Administrador. Resumo das unidades do vínculo (ou da escolhida no topo, RNF-58): três números, aulas de hoje e aniversariantes.
export function AdministratorHomePage({ now = () => new Date() }: { now?: () => Date }) {
  const { t } = useTranslation();
  const { state } = useSession();
  const firstName = (state.status === "ready" ? (state.session.account.name ?? "") : "").trim().split(" ")[0];
  const { unitId } = useSelectedUnit();
  const scope = useUnitScope();
  const { permissions } = usePermissions();
  const canNotify = !!permissions && permissions.ANNOUNCEMENTS !== "NONE";
  const { status, data, reload } = useResource<AdministratorHomeData>(scope.status === "ready" ? `/home/administrator${unitId ? `?unitId=${unitId}` : ""}` : null);
  const [notice, setNotice] = useState<LessonNotice | null>(null);
  const date = now().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: DEFAULT_TZ });

  let body;
  if (scope.status === "forbidden" || status === "forbidden") body = <ForbiddenState variant="card" />;
  else if (scope.status === "error") body = <ErrorState variant="card" onRetry={scope.retry} />;
  else if (status === "idle" || status === "loading") body = <LoadingState variant="card" />;
  else if (status !== "ready" || !data) body = <ErrorState variant="card" onRetry={reload} />;
  else if (data.units.length === 0) body = <EmptyState variant="card" title={t("home.administrator.empty")} text={t("home.administrator.emptyText")} />;
  else {
    const showUnit = data.units.length > 1;
    body = (
      <>
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label={t("home.administrator.activeStudents")} value={data.activeStudents} />
          <Stat
            label={t("home.administrator.received")}
            value={formatCurrency(data.receivedCents)}
            tone="ok"
            note={
              <Link to={hrefOf("dailyReceipts")} className={LINK}>
                {t("home.administrator.receivedLink")}
              </Link>
            }
          />
          <Stat
            label={t("home.administrator.overdue")}
            value={formatCurrency(data.overdueCents)}
            tone="danger"
            note={
              data.overdueCount > 0 ? (
                <Link to={hrefOf("overdue")} className={LINK}>
                  {t("home.administrator.overdueCount", { count: data.overdueCount })}
                </Link>
              ) : (
                t("home.administrator.overdueNone")
              )
            }
          />
        </div>
        <Section title={t("home.administrator.lessons")} heading="h2">
          {data.lessonsToday.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("home.administrator.noLessons")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {data.lessonsToday.map((l) => (
                <li key={l.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold tabular-nums">{l.startsAt}</span>
                      <span className="font-semibold">{l.class?.name ?? l.title}</span>
                      {l.cancelled && <Badge tone="danger">{t("agenda.cancelled")}</Badge>}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                      <ModalityDot name={l.modality.name} />
                      <span>{l.teacher.name}</span>
                      <span>{t("home.administrator.students", { count: l.activeStudents })}</span>
                      {showUnit && <span>{l.unit.name}</span>}
                    </div>
                  </div>
                  {canNotify && (
                    <Button variant="whatsapp" className="h-11 w-full sm:w-auto" onClick={() => setNotice(noticeOf(l))}>
                      <MessageCircle aria-hidden="true" />
                      {t("agenda.panel.notify")}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Section>
        <BirthdaysCard />
        <AnnounceLessonDialog notice={notice} onClose={() => setNotice(null)} />
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={firstName ? t("home.administrator.greeting", { name: firstName }) : t("home.administrator.greetingNoName")} subtitle={date} />
      {body}
    </div>
  );
}
