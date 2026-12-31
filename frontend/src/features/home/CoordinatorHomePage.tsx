import { Link } from "react-router";
import { useTranslation } from "react-i18next";
import { Section } from "@/components/Card";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { PageHeader } from "@/components/ui/page-header";
import { Stat } from "@/components/ui/stat";
import { useSession } from "@/features/auth/SessionProvider";
import type { GenerationPreview } from "@/features/charges/types";
import { useResource } from "@/features/students/useStudentRecord";
import { AttentionList, attentionGroups } from "@/features/home/AttentionList";
import { GettingStartedCard } from "@/features/home/GettingStartedCard";
import { PaymentCases } from "@/features/home/PaymentCases";
import { DEFAULT_TZ, formatCurrency, formatDate, relativeDay, signedMoney } from "@/lib/format";
import { hrefOf } from "@/routes";

// Espelha CoordinatorHome do OpenAPI (RF-INI-01); valores em centavos.
export interface CoordinatorHomeUnit {
  id: string;
  name: string;
  activeStudents: number;
  receivedCents: number;
  receivedPreviousCents: number;
  overdueCents: number;
  overdueCount: number;
  dueTodayCount: number;
  pendingProofs: number;
  blockingSoonCount: number;
  unpaidStudentsCount: number;
  openRequests: number;
  termPendingCount: number;
  incompleteCount: number;
  emailProblemCount: number;
  classesWithoutHeadCount: number;
}
export interface CoordinatorHomeData {
  activeStudents: number;
  receivedCents: number;
  receivedPreviousCents: number;
  /** Devolvido no mês corrente; o recebido já vem sem ele. */
  refundedCents: number;
  monthDueCents: number;
  studentsIn: number;
  studentsOut: number;
  overdueCents: number;
  overdueCount: number;
  termPendingCount: number;
  incompleteCount: number;
  emailProblemCount: number;
  units: CoordinatorHomeUnit[];
  deletionRequests: CoordinatorHomeDeletionRequest[];
}
// RF-LGP-03: pedido de exclusão aberto da organização, com os alunos ligados à conta.
export interface CoordinatorHomeDeletionRequest {
  id: string;
  requestedAt: string;
  dueAt: string;
  students: { id: string; name: string }[];
}

const NOTE_LINK = "inline-flex min-h-11 items-center underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const monthName = (year: number, month: number) => new Date(Date.UTC(year, month - 1, 15)).toLocaleDateString("pt-BR", { month: "long", timeZone: "UTC" });

// D4: "o mesmo dia" do mês anterior (31/03 compara até 28/02), na data do fuso padrão.
function previousPeriod(now: Date) {
  const [year, month, day] = now.toLocaleDateString("en-CA", { timeZone: DEFAULT_TZ }).split("-").map(Number);
  const last = new Date(Date.UTC(year, month - 1, 0)).getUTCDate();
  return { month: monthName(year, month - 1), day: Math.min(day, last) };
}

// RF-LGP-03: dias de calendário até o prazo (D4); prazo passado continua na lista enquanto o pedido está aberto.
export function deadlineLabel(t: (key: string, options: { count: number }) => string, dueAt: string, now: Date): string {
  const late = relativeDay(dueAt, now) ?? 0;
  if (late === 0) return t("home.coordinator.deletion.today", { count: 0 });
  return late > 0 ? t("home.coordinator.deletion.late", { count: late }) : t("home.coordinator.deletion.left", { count: -late });
}

// RF-INI-01: Início do Coordenador. Resumo da academia, cada número com atalho para quem resolve.
export function CoordinatorHomePage({ now = () => new Date() }: { now?: () => Date }) {
  const { t } = useTranslation();
  const { state } = useSession();
  const firstName = (state.status === "ready" ? (state.session.account.name ?? "") : "").trim().split(" ")[0];
  const home = useResource<CoordinatorHomeData>("/home/coordinator");
  // D8 (#1269): "o que vence nos próximos 30 dias" é a própria prévia (o que já nasceu e o que vai nascer), para os números serem os da tela de destino.
  const preview = useResource<GenerationPreview>("/billing/generation-preview");
  const { data } = home;
  const date = now().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: DEFAULT_TZ });
  const reload = () => {
    home.reload();
    preview.reload();
  };

  let body;
  const statuses = [home.status, preview.status];
  if (statuses.includes("forbidden")) body = <ForbiddenState variant="card" />;
  else if (statuses.some((s) => s === "idle" || s === "loading")) body = <LoadingState variant="card" />;
  else if (!data || !preview.data || statuses.some((s) => s !== "ready")) body = <ErrorState variant="card" onRetry={reload} />;
  else if (data.units.length === 0) body = <EmptyState variant="card" title={t("home.coordinator.empty")} text={t("home.coordinator.emptyText")} />;
  else {
    const groups = attentionGroups(data.units, {
      termPendingCount: data.termPendingCount,
      incompleteCount: data.incompleteCount,
      emailProblemCount: data.emailProblemCount,
    });

    const previous = previousPeriod(now());
    const delta = data.receivedPreviousCents > 0 ? Math.round(((data.receivedCents - data.receivedPreviousCents) * 100) / data.receivedPreviousCents) : null;
    // Sem base positiva não há percentual; "nada recebido" só quando o mês anterior fechou em zero.
    const comparison =
      delta !== null
        ? t(delta < 0 ? "home.coordinator.receivedLess" : "home.coordinator.receivedMore", { ...previous, percent: Math.abs(delta) })
        : data.receivedPreviousCents === 0
          ? t("home.coordinator.receivedNone", previous)
          : "";
    const refunded = data.refundedCents > 0 && <span className="whitespace-nowrap">{t("home.coordinator.refundedHint", { value: formatCurrency(data.refundedCents) })}</span>;
    const receivedNote = refunded ? (
      <>
        {comparison && `${comparison} · `}
        {refunded}
      </>
    ) : (
      comparison || undefined
    );
    const upcomingCents = preview.data.totalCents + preview.data.alreadyCreated.totalCents;
    const upcomingCount = preview.data.count + preview.data.alreadyCreated.count;

    body = (
      <>
        <PaymentCases onResolved={home.reload}>
          {groups.length > 0 ? <AttentionList groups={groups} /> : undefined}
        </PaymentCases>
        <GettingStartedCard />
        {data.deletionRequests.length > 0 && (
          <Section title={t("home.coordinator.deletion.title")} heading="h2">
            <ul className="flex flex-col gap-3">
              {data.deletionRequests.map((r) => (
                <li key={r.id} className="flex flex-col gap-1">
                  <span className="flex flex-wrap gap-x-2">
                    {r.students.map((s) => (
                      <Link key={s.id} to={hrefOf("studentRecord", { id: s.id })} className="font-semibold text-primary underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                        {s.name}
                      </Link>
                    ))}
                  </span>
                  <span>{t("home.coordinator.deletion.requested", { date: formatDate(r.requestedAt) })} · {deadlineLabel(t, r.dueAt, now())}</span>
                </li>
              ))}
            </ul>
          </Section>
        )}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label={t("home.coordinator.received")} value={signedMoney(data.receivedCents)} note={receivedNote} tone={delta === null ? "neutral" : delta < 0 ? "danger" : "ok"} />
          <Stat
            label={t("home.coordinator.overdue")}
            value={formatCurrency(data.overdueCents)}
            tone="danger"
            note={
              data.overdueCount > 0 ? (
                <>
                  <Link to={hrefOf("overdue")} className={NOTE_LINK}>
                    {t("home.coordinator.overdueCount", { count: data.overdueCount })}
                  </Link>
                  {data.monthDueCents > 0 && ` · ${t("home.coordinator.overdueShare", { percent: Math.round((data.overdueCents * 100) / data.monthDueCents) })}`}
                </>
              ) : (
                t("home.coordinator.overdueNone")
              )
            }
          />
          <Stat
            label={t("home.coordinator.activeStudents")}
            value={data.activeStudents}
            note={`${t("home.coordinator.studentsIn", { count: data.studentsIn })} · ${t("home.coordinator.studentsOut", { count: data.studentsOut })}`}
          />
          <Stat
            label={t("home.coordinator.forecast")}
            value={formatCurrency(upcomingCents)}
            note={
              <Link to={hrefOf("upcomingCharges")} className={NOTE_LINK}>
                {t("home.coordinator.forecastCount", { count: upcomingCount })}
              </Link>
            }
          />
        </div>
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={firstName ? t("home.coordinator.greeting", { name: firstName }) : t("home.coordinator.greetingNoName")} subtitle={date} />
      {body}
    </div>
  );
}
