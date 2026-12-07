import { useState } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { Section } from "@/components/Card";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ModalityDot } from "@/components/ui/modality-dot";
import { PageHeader } from "@/components/ui/page-header";
import { useSession } from "@/features/auth/SessionProvider";
import { usePermissions } from "@/features/permissions/usePermissions";
import { BirthdaysCard } from "@/features/students/BirthdaysCard";
import { StudentSimpleRow, type SimpleStudent } from "@/features/students/StudentSimpleList";
import { useResource } from "@/features/students/useStudentRecord";
import { DEFAULT_TZ } from "@/lib/format";
import { hrefOf } from "@/routes";

// Espelha TeacherHome do OpenAPI (RF-INI-03).
interface Ref {
  id: string;
  name: string;
}
export interface TeacherHomeLesson {
  id: string;
  day: "TODAY" | "TOMORROW";
  date: string;
  startsAt: string;
  endsAt: string;
  cancelled: boolean;
  class: Ref | null;
  title: string | null;
  unit: Ref;
  modality: Ref;
  substitute: boolean;
  replaces: Ref | null;
  canOpen: boolean;
  activeStudents: number;
  students: SimpleStudent[];
}
export interface TeacherHomeData {
  lessons: TeacherHomeLesson[];
  unitCount: number;
}

const LIMIT = 5;

function LessonItem({ lesson: l, showUnit, canRecord }: { lesson: TeacherHomeLesson; showUnit: boolean; canRecord: boolean }) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const recordHref = canRecord ? (studentId: string) => hrefOf("teacherRecord", { id: l.id, studentId }) : undefined;
  return (
    <li className="flex flex-col gap-3 py-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold tabular-nums">{l.startsAt}</span>
            <span className="font-semibold">{l.class?.name ?? l.title}</span>
            {l.substitute && <Badge tone="warn">{t("agenda.substitute")}</Badge>}
            {l.cancelled && <Badge tone="danger">{t("agenda.cancelled")}</Badge>}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <ModalityDot name={l.modality.name} />
            {showUnit && <span>{l.unit.name}</span>}
            {l.class && <span>{t("home.teacher.students", { count: l.activeStudents })}</span>}
            {l.substitute && l.replaces && <span>{t("home.teacher.replaces", { name: l.replaces.name })}</span>}
          </div>
        </div>
        {l.canOpen && (
          <Button asChild variant="outline" className="h-11 w-full sm:w-auto">
            <Link to={hrefOf("lesson", { id: l.id })}>{t("home.teacher.open")}</Link>
          </Button>
        )}
      </div>
      {l.students.length > 0 && (
        <>
          <ul className="flex flex-col gap-2">
            {(all ? l.students : l.students.slice(0, LIMIT)).map((s) => (
              <StudentSimpleRow key={s.id} s={s} recordHref={recordHref} />
            ))}
          </ul>
          {!all && l.students.length > LIMIT && (
            <Button variant="ghost" className="min-h-11 self-start" onClick={() => setAll(true)}>
              {t("students.simple.showAll", { count: l.students.length })}
            </Button>
          )}
          {!canRecord && <p className="text-sm text-muted-foreground">{t("students.simple.noRecord")}</p>}
        </>
      )}
    </li>
  );
}

// RF-INI-03: Início do Professor. Aulas dele de hoje e amanhã com a lista simples dos alunos, e os aniversariantes.
export function TeacherHomePage({ now = () => new Date() }: { now?: () => Date }) {
  const { t } = useTranslation();
  const { state } = useSession();
  const firstName = (state.status === "ready" ? (state.session.account.name ?? "") : "").trim().split(" ")[0];
  const { permissions } = usePermissions();
  const canRecord = !!permissions && permissions.STUDENT_RECORD !== "NONE";
  const { status, data, reload } = useResource<TeacherHomeData>("/home/teacher");
  const date = now().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: DEFAULT_TZ });

  let body;
  if (status === "forbidden") body = <ForbiddenState variant="card" />;
  else if (status === "idle" || status === "loading") body = <LoadingState variant="card" />;
  else if (status !== "ready" || !data) body = <ErrorState variant="card" onRetry={reload} />;
  else if (data.lessons.length === 0) body = <EmptyState variant="card" title={t("home.teacher.empty")} text={t("home.teacher.emptyText")} />;
  else {
    body = (["TODAY", "TOMORROW"] as const).map((day) => {
      const lessons = data.lessons.filter((l) => l.day === day);
      return (
        <Section key={day} title={t(day === "TODAY" ? "home.teacher.today" : "home.teacher.tomorrow")} heading="h2">
          {lessons.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t(day === "TODAY" ? "home.teacher.noLessonsToday" : "home.teacher.noLessonsTomorrow")}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {lessons.map((l) => (
                <LessonItem key={l.id} lesson={l} showUnit={data.unitCount > 1} canRecord={canRecord} />
              ))}
            </ul>
          )}
        </Section>
      );
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={firstName ? t("home.teacher.greeting", { name: firstName }) : t("home.teacher.greetingNoName")} subtitle={date} />
      {body}
      <BirthdaysCard />
    </div>
  );
}
