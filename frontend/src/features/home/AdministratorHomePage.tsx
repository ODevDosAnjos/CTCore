import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { Section } from "@/components/Card";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ModalityDot } from "@/components/ui/modality-dot";
import { PageHeader } from "@/components/ui/page-header";
import { Stat } from "@/components/ui/stat";
import { useSession } from "@/features/auth/SessionProvider";
import { BirthdaysLine } from "@/features/students/BirthdaysCard";
import { useResource } from "@/features/students/useStudentRecord";
import { useSelectedUnit, useUnitScope } from "@/features/units/UnitScopeProvider";
import { AttentionList, attentionGroups } from "@/features/home/AttentionList";
import { GettingStartedCard } from "@/features/home/GettingStartedCard";
import { PaymentCases } from "@/features/home/PaymentCases";
import { DEFAULT_TZ, formatCurrency, signedMoney } from "@/lib/format";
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
  status: "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  class: Ref | null;
  title: string | null;
  unit: Ref;
  modality: Ref;
  teacher: Ref | null;
  activeStudents: number;
}
export interface AdministratorHomeUnit extends Ref {
  overdueCount: number;
  pendingProofs: number;
  blockingSoonCount: number;
  openRequests: number;
  termPendingCount: number;
  incompleteCount: number;
  emailProblemCount: number;
  classesWithoutHeadCount: number;
}
export interface AdministratorHomeData {
  receivedTodayCents: number;
  /** Devolvido hoje; o recebido já vem sem ele. */
  refundedTodayCents: number;
  receivedTodayCount: number;
  dueTodayCents: number;
  dueTodayCount: number;
  termPendingCount: number;
  incompleteCount: number;
  emailProblemCount: number;
  units: AdministratorHomeUnit[];
  lessonsToday: AdministratorHomeLesson[];
}

const NOTE_LINK = "inline-flex min-h-11 items-center underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

// RF-INI-02: Início do Administrador. Primeiro o que pede ação nas unidades do vínculo (ou na escolhida no topo, RNF-58), depois o dia.
export function AdministratorHomePage({ now = () => new Date() }: { now?: () => Date }) {
  const { t } = useTranslation();
  const { state } = useSession();
  const firstName = (state.status === "ready" ? (state.session.account.name ?? "") : "").trim().split(" ")[0];
  const { unitId } = useSelectedUnit();
  const scope = useUnitScope();
  const { status, data, reload } = useResource<AdministratorHomeData>(scope.status === "ready" ? `/home/administrator${unitId ? `?unitId=${unitId}` : ""}` : null);
  const date = now().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: DEFAULT_TZ });

  let body;
  if (scope.status === "forbidden" || status === "forbidden") body = <ForbiddenState variant="card" />;
  else if (scope.status === "error") body = <ErrorState variant="card" onRetry={scope.retry} />;
  else if (status === "idle" || status === "loading") body = <LoadingState variant="card" />;
  else if (status !== "ready" || !data) body = <ErrorState variant="card" onRetry={reload} />;
  else if (data.units.length === 0) body = <EmptyState variant="card" title={t("home.administrator.empty")} text={t("home.administrator.emptyText")} />;
  else {
    const showUnit = data.units.length > 1;
    // "Vencem hoje" não se repete na atenção: já é um dos cartões.
    const groups = attentionGroups(
      data.units,
      { termPendingCount: data.termPendingCount, incompleteCount: data.incompleteCount, emailProblemCount: data.emailProblemCount },
      ["dueTodayCount"],
    );
    const lessons = data.lessonsToday;
    const next = lessons.find((l) => l.status === "SCHEDULED");
    body = (
      <>
        <PaymentCases showUnit={showUnit} onResolved={reload}>
          {groups.length > 0 ? <AttentionList groups={groups} units={data.units} byUnit={showUnit} /> : undefined}
        </PaymentCases>
        <GettingStartedCard />
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat
            label={t("home.administrator.received")}
            value={signedMoney(data.receivedTodayCents)}
            tone="ok"
            note={
              <>
                <Link to={hrefOf("dailyReceipts")} className={NOTE_LINK}>
                  {t("home.administrator.receivedCount", { count: data.receivedTodayCount })}
                </Link>
                {data.refundedTodayCents > 0 && (
                  <>
                    {" · "}
                    <span className="whitespace-nowrap">{t("home.administrator.refundedHint", { value: formatCurrency(data.refundedTodayCents) })}</span>
                  </>
                )}
              </>
            }
          />
          <Stat
            label={t("home.administrator.dueToday")}
            value={formatCurrency(data.dueTodayCents)}
            note={
              <Link to={`${hrefOf("collections")}?quick=DUE_TODAY&type=MONTHLY`} className={NOTE_LINK}>
                {t("home.administrator.dueTodayCount", { count: data.dueTodayCount })}
              </Link>
            }
          />
          {lessons.length > 0 && (
            <Stat
              label={t("home.administrator.lessonsCount")}
              value={lessons.filter((l) => !l.cancelled).length}
              note={next && t("home.administrator.nextLesson", { time: next.startsAt })}
            />
          )}
        </div>
        {lessons.length > 0 && (
          <Section
            title={t("home.administrator.lessons")}
            heading="h2"
            action={
              <Button asChild variant="secondary" className="h-11">
                <Link to={hrefOf("agenda")}>{t("home.administrator.openAgenda")}</Link>
              </Button>
            }
          >
            <ul className="flex flex-col divide-y divide-border">
              {lessons.map((l) => (
                <li key={l.id} className="flex min-w-0 flex-col gap-1 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold tabular-nums">{l.startsAt}</span>
                    <span className="font-semibold">{l.class?.name ?? l.title}</span>
                    <StatusBadge status={l.status} label={t(`agenda.panel.statuses.${l.status}`)} />
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                    <ModalityDot name={l.modality.name} />
                    <span>{l.teacher?.name ?? t("agenda.teacherPending")}</span>
                    <span>{t("home.administrator.students", { count: l.activeStudents })}</span>
                    {showUnit && <span>{l.unit.name}</span>}
                  </div>
                </li>
              ))}
            </ul>
          </Section>
        )}
        <BirthdaysLine />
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
