import { useState } from "react";
import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { Section } from "@/components/Card";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ModalityDot } from "@/components/ui/modality-dot";
import { PageHeader } from "@/components/ui/page-header";
import { cardName } from "@/features/agenda/WeekBoard";
import { useSession } from "@/features/auth/SessionProvider";
import { usePermissions } from "@/features/permissions/usePermissions";
import { BirthdaysLine } from "@/features/students/BirthdaysCard";
import { StudentSimpleRow, type SimpleStudent } from "@/features/students/StudentSimpleList";
import { useResource } from "@/features/students/useStudentRecord";
import { DEFAULT_TZ, relativeDay } from "@/lib/format";
import { hrefOf } from "@/routes";

// Espelha TeacherHome do OpenAPI (RF-INI-03).
interface Ref {
  id: string;
  name: string;
}
export interface TeacherHomeWeekLesson {
  id: string;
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
}
export interface TeacherHomeLesson extends TeacherHomeWeekLesson {
  activeStudents: number;
  students: SimpleStudent[];
}
export interface TeacherHomeData {
  next: TeacherHomeLesson | null;
  week: TeacherHomeWeekLesson[];
  unitCount: number;
}

const LIMIT = 5;

/** "Hoje", "Amanhã" ou "Sex, 13/11". */
function useDayLabel(now: () => Date) {
  const { t } = useTranslation();
  return (date: string) => {
    const ago = relativeDay(date, now());
    if (ago === 0) return t("home.teacher.today");
    if (ago === -1) return t("home.teacher.tomorrow");
    const d = new Date(`${date}T12:00:00Z`);
    const weekday = d.toLocaleDateString("pt-BR", { weekday: "short", timeZone: "UTC" }).replace(".", "");
    const dayMonth = d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" });
    return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}, ${dayMonth}`;
  };
}

/** Nome sem dias e horário; a modalidade só vem quando o nome não a diz (R2 das telas). */
function lessonName(l: TeacherHomeWeekLesson) {
  const name = l.class ? cardName(l.class.name) : (l.title ?? "");
  return { name, modality: name.toLocaleLowerCase("pt-BR").includes(l.modality.name.toLocaleLowerCase("pt-BR")) ? null : l.modality.name };
}

function LessonSummary({ lesson: l, when, unit, students }: { lesson: TeacherHomeWeekLesson; when: string; unit: boolean; students?: number }) {
  const { t } = useTranslation();
  const { name, modality } = lessonName(l);
  return (
    <span className="flex min-w-0 flex-col gap-1">
      <span className="flex flex-wrap items-center gap-2">
        <span className="font-semibold tabular-nums">
          {when} · {l.startsAt}
        </span>
        <span className="break-words font-semibold">{name}</span>
        {l.substitute && <Badge tone="warn">{t("agenda.substitute")}</Badge>}
        {l.cancelled && <Badge tone="danger">{t("agenda.cancelled")}</Badge>}
      </span>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground empty:hidden">
        {modality && <ModalityDot name={modality} />}
        {unit && <span>{l.unit.name}</span>}
        {students !== undefined && <span>{t("home.teacher.students", { count: students })}</span>}
        {l.substitute && l.replaces && <span>{t("home.teacher.replaces", { name: l.replaces.name })}</span>}
      </span>
    </span>
  );
}

function NextLesson({ lesson: l, when, canRecord }: { lesson: TeacherHomeLesson; when: string; canRecord: boolean }) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  // D4: sem poder abrir a aula, o nome do aluno também não leva à ficha.
  const recordHref = canRecord && l.canOpen ? (studentId: string) => hrefOf("teacherRecord", { id: l.id, studentId }) : undefined;
  return (
    <Section title={t("home.teacher.nextLesson")} heading="h2">
      <div className="flex flex-col gap-3">
        <LessonSummary lesson={l} when={when} unit students={l.class ? l.activeStudents : undefined} />
        {l.students.length > 0 && (
          <ul className="flex flex-col gap-2">
            {(all ? l.students : l.students.slice(0, LIMIT)).map((s) => (
              <StudentSimpleRow key={s.id} s={s} recordHref={recordHref} showNoBelt />
            ))}
          </ul>
        )}
        {!all && l.students.length > LIMIT && (
          <Button variant="ghost" className="min-h-11 self-start" onClick={() => setAll(true)}>
            {t("students.simple.showAll", { count: l.students.length })}
          </Button>
        )}
        {l.canOpen && (
          <Button asChild className="h-11 w-full sm:w-auto sm:self-start">
            <Link to={hrefOf("lesson", { id: l.id })}>{t("home.teacher.open")}</Link>
          </Button>
        )}
      </div>
    </Section>
  );
}

// RF-INI-03: Início do Professor. A próxima aula com os alunos, as demais dos próximos 7 dias e, se houver, os aniversariantes.
export function TeacherHomePage({ now = () => new Date() }: { now?: () => Date }) {
  const { t } = useTranslation();
  const { state } = useSession();
  const firstName = (state.status === "ready" ? (state.session.account.name ?? "") : "").trim().split(" ")[0];
  const { permissions } = usePermissions();
  const canRecord = !!permissions && permissions.STUDENT_RECORD !== "NONE";
  const { status, data, reload } = useResource<TeacherHomeData>("/home/teacher");
  const dayLabel = useDayLabel(now);
  const date = now().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: DEFAULT_TZ });

  let body;
  if (status === "forbidden") body = <ForbiddenState variant="card" />;
  else if (status === "idle" || status === "loading") body = <LoadingState variant="card" />;
  else if (status !== "ready" || !data) body = <ErrorState variant="card" onRetry={reload} />;
  else {
    const { next, week, unitCount } = data;
    const nextInWeek = !!next && (relativeDay(next.date, now()) ?? 0) >= -6;
    body = (
      <>
        {next && <NextLesson key={next.id} lesson={next} when={dayLabel(next.date)} canRecord={canRecord} />}
        {week.length > 0 ? (
          <Section title={t("home.teacher.week")} heading="h2">
            <ul className="flex flex-col divide-y divide-border">
              {week.map((l) => {
                const summary = <LessonSummary lesson={l} when={dayLabel(l.date)} unit={unitCount > 1} />;
                return (
                  <li key={l.id}>
                    {l.canOpen ? (
                      <Link to={hrefOf("lesson", { id: l.id })} className="flex min-h-11 items-center py-2 hover:bg-muted">
                        {summary}
                      </Link>
                    ) : (
                      <div className="flex min-h-11 items-center py-2">{summary}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          </Section>
        ) : (
          !nextInWeek && <p className="text-sm text-muted-foreground">{t("home.teacher.noWeek")}</p>
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={firstName ? t("home.teacher.greeting", { name: firstName }) : t("home.teacher.greetingNoName")} subtitle={date} />
      {body}
      <BirthdaysLine />
    </div>
  );
}
