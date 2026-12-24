import { Link, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { Section } from "@/components/Card";
import { DataTable, type Column } from "@/components/query/DataTable";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { PageHeader } from "@/components/ui/page-header";
import { Stat } from "@/components/ui/stat";
import { useSession } from "@/features/auth/SessionProvider";
import type { GenerationPreview } from "@/features/charges/types";
import { useResource } from "@/features/students/useStudentRecord";
import { useSelectedUnit, useUnitScope } from "@/features/units/UnitScopeProvider";
import { PaymentCases } from "@/features/home/PaymentCases";
import { DEFAULT_TZ, formatCurrency, formatDate, relativeDay } from "@/lib/format";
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
  openRequests: number;
  termPendingCount: number;
  incompleteCount: number;
  emailProblemCount: number;
}
export interface CoordinatorHomeData {
  activeStudents: number;
  receivedCents: number;
  receivedPreviousCents: number;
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

const LINK = "inline-flex min-h-11 min-w-11 items-center font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const NOTE_LINK = "inline-flex min-h-11 items-center underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

// R2: os grupos de "Precisa de atenção", com a contagem por unidade e a lista filtrada que resolve.
const GROUPS = [
  { key: "overdue", count: "overdueCount", screen: "overdue", query: "" },
  { key: "dueToday", count: "dueTodayCount", screen: "collections", query: "?quick=DUE_TODAY" },
  { key: "proofs", count: "pendingProofs", screen: "paymentProofs", query: "" },
  { key: "blocking", count: "blockingSoonCount", screen: "overdue", query: "?faixa=BLOCKING_SOON" },
  { key: "requests", count: "openRequests", screen: "requests", query: "" },
  { key: "termPending", count: "termPendingCount", screen: "students", query: "?seal=TERM_PENDING&status=ACTIVE" },
  { key: "incomplete", count: "incompleteCount", screen: "students", query: "?seal=INCOMPLETE_REGISTRATION&status=ACTIVE" },
  { key: "emailProblem", count: "emailProblemCount", screen: "students", query: "?seal=EMAIL_PROBLEM&status=ACTIVE" },
] as const;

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

// RF-INI-01: Início do Coordenador. Resumo da organização (ou da unidade escolhida no topo, RNF-58), cada número com atalho para quem resolve.
export function CoordinatorHomePage({ now = () => new Date() }: { now?: () => Date }) {
  const { t } = useTranslation();
  const { state } = useSession();
  const firstName = (state.status === "ready" ? (state.session.account.name ?? "") : "").trim().split(" ")[0];
  const { unitId, all } = useSelectedUnit();
  const scope = useUnitScope();
  const navigate = useNavigate();
  const query = unitId ? `?unitId=${unitId}` : "";
  const home = useResource<CoordinatorHomeData>(scope.status === "ready" ? `/home/coordinator${query}` : null);
  // D8: o "Previsto" é a própria prévia da geração, para os números serem os da tela de destino.
  const preview = useResource<GenerationPreview>(scope.status === "ready" ? `/billing/generation-preview${query}` : null);
  const { data } = home;
  const date = now().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: DEFAULT_TZ });
  const reload = () => {
    home.reload();
    preview.reload();
  };

  // O atalho escolhe a unidade (ou "Todas") no topo e abre a lista filtrada que resolve (D4).
  const go = (id: string, href: string) => {
    scope.select(id);
    navigate(href);
  };

  let body;
  const statuses = [home.status, preview.status];
  if (scope.status === "forbidden" || statuses.includes("forbidden")) body = <ForbiddenState variant="card" />;
  else if (scope.status === "error") body = <ErrorState variant="card" onRetry={scope.retry} />;
  else if (statuses.some((s) => s === "idle" || s === "loading")) body = <LoadingState variant="card" />;
  else if (!data || !preview.data || statuses.some((s) => s !== "ready")) body = <ErrorState variant="card" onRetry={reload} />;
  else if (data.units.length === 0) body = <EmptyState variant="card" title={t("home.coordinator.empty")} text={t("home.coordinator.emptyText")} />;
  else {
    const byUnit = all && data.units.length > 1;
    // Os selos contam alunos, e o mesmo aluno aparece em mais de uma unidade: o total vem do servidor, não da soma.
    const distinct: Partial<Record<(typeof GROUPS)[number]["count"], number>> = {
      termPendingCount: data.termPendingCount,
      incompleteCount: data.incompleteCount,
      emailProblemCount: data.emailProblemCount,
    };
    const groups = GROUPS.map((g) => ({
      ...g,
      href: `${hrefOf(g.screen)}${g.query}`,
      total: distinct[g.count] ?? data.units.reduce((n, u) => n + u[g.count], 0),
    })).filter((g) => g.total > 0);
    const attention = groups.length > 0 && (
      <ul className="flex flex-col divide-y divide-border">
        {groups.map((g) => {
          const label = t(`home.coordinator.attention.${g.key}`);
          return (
            <li key={g.key} className="flex flex-col gap-x-4 py-1 sm:flex-row sm:items-center sm:justify-between">
              <span className="flex items-center gap-2">
                <span>{label}</span>
                <button type="button" className={`${LINK} justify-center`} aria-label={t("home.coordinator.attention.total", { group: label, value: g.total })} onClick={() => navigate(g.href)}>
                  {g.total}
                </button>
              </span>
              {byUnit && (
                <span className="flex flex-wrap gap-x-4">
                  {data.units
                    .filter((u) => u[g.count] > 0)
                    .map((u) => (
                      <button key={u.id} type="button" className={LINK} aria-label={t("home.coordinator.attention.unit", { group: label, unit: u.name, value: u[g.count] })} onClick={() => go(u.id, g.href)}>
                        {t("home.coordinator.perUnit", { name: u.name, value: u[g.count] })}
                      </button>
                    ))}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    );

    const previous = previousPeriod(now());
    const delta = data.receivedPreviousCents > 0 ? Math.round(((data.receivedCents - data.receivedPreviousCents) * 100) / data.receivedPreviousCents) : null;
    const receivedNote =
      delta === null ? t("home.coordinator.receivedNone", previous) : t(delta < 0 ? "home.coordinator.receivedLess" : "home.coordinator.receivedMore", { ...previous, percent: Math.abs(delta) });
    // referenceMonth "aaaa-mm-dd": o mês que nasce no próximo dia 1º.
    const [year, month] = preview.data.referenceMonth.split("-").map(Number);

    const columns: Column<CoordinatorHomeUnit>[] = [
      { key: "unit", label: t("home.coordinator.unit"), render: (u) => u.name },
      { key: "students", label: t("home.coordinator.activeStudents"), align: "center", render: (u) => u.activeStudents },
      {
        key: "received",
        label: t("home.coordinator.received"),
        numeric: true,
        render: (u) => <span className="whitespace-nowrap">{formatCurrency(u.receivedCents)}</span>,
      },
      { key: "previous", label: t("home.coordinator.previous"), numeric: true, render: (u) => <span className="whitespace-nowrap">{formatCurrency(u.receivedPreviousCents)}</span> },
      { key: "overdue", label: t("home.coordinator.overdue"), numeric: true, render: (u) => <span className="whitespace-nowrap">{formatCurrency(u.overdueCents)}</span> },
      {
        key: "pendings",
        label: t("home.coordinator.pendings"),
        align: "center",
        render: (u) => {
          const value = GROUPS.reduce((n, g) => n + u[g.count], 0);
          return value === 0 ? (
            value
          ) : (
            <button type="button" className={`${LINK} justify-center`} aria-label={t("home.coordinator.openPendings", { unit: u.name, value })} onClick={() => scope.select(u.id)}>
              {value}
            </button>
          );
        },
      },
    ];

    body = (
      <>
        <PaymentCases showUnit onResolved={home.reload}>
          {attention || undefined}
        </PaymentCases>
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
          <Stat label={t("home.coordinator.received")} value={formatCurrency(data.receivedCents)} note={receivedNote} tone={delta === null ? "neutral" : delta < 0 ? "danger" : "ok"} />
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
            label={t("home.coordinator.forecast", { month: monthName(year, month) })}
            value={formatCurrency(preview.data.totalCents)}
            note={
              <Link to={hrefOf("upcomingCharges")} className={NOTE_LINK}>
                {t("home.coordinator.forecastCount", { count: preview.data.count })}
              </Link>
            }
          />
        </div>
        {byUnit && (
          <Section title={t("home.coordinator.byUnit")} heading="h2">
            <DataTable columns={columns} rows={data.units} rowKey={(u) => u.id} order="" onOrder={() => {}} />
          </Section>
        )}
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
