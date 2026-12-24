import { Link, useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { Section } from "@/components/Card";
import { DataTable, type Column } from "@/components/query/DataTable";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { PageHeader } from "@/components/ui/page-header";
import { Stat } from "@/components/ui/stat";
import { useSession } from "@/features/auth/SessionProvider";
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
  pendingProofs: number;
  openRequests: number;
}
export interface CoordinatorHomeData {
  activeStudents: number;
  receivedCents: number;
  receivableCents: number;
  overdueCents: number;
  overdueCount: number;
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

type Row = { id: string; name: string; pendingProofs: number; openRequests: number; total?: boolean };

const LINK = "inline-flex min-h-11 min-w-11 items-center justify-end font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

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
  const { status, data, reload } = useResource<CoordinatorHomeData>(scope.status === "ready" ? `/home/coordinator${unitId ? `?unitId=${unitId}` : ""}` : null);
  const date = now().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: DEFAULT_TZ });

  // O atalho escolhe a unidade da linha no topo e abre a tela que resolve (D4).
  const go = (id: string, screen: string) => {
    scope.select(id);
    navigate(hrefOf(screen));
  };
  const shortcut = (row: Row, value: number, screen: string, label: string) =>
    row.total || value === 0 ? (
      value
    ) : (
      <button type="button" className={LINK} aria-label={t(label, { value, unit: row.name })} onClick={() => go(row.id, screen)}>
        {value}
      </button>
    );

  let body;
  if (scope.status === "forbidden" || status === "forbidden") body = <ForbiddenState variant="card" />;
  else if (scope.status === "error") body = <ErrorState variant="card" onRetry={scope.retry} />;
  else if (status === "idle" || status === "loading") body = <LoadingState variant="card" />;
  else if (status !== "ready" || !data) body = <ErrorState variant="card" onRetry={reload} />;
  else if (data.units.length === 0) body = <EmptyState variant="card" title={t("home.coordinator.empty")} text={t("home.coordinator.emptyText")} />;
  else {
    const split = (value: (u: CoordinatorHomeUnit) => string) =>
      all && data.units.length > 1 ? data.units.map((u) => t("home.coordinator.perUnit", { name: u.name, value: value(u) })).join(" · ") : undefined;
    const rows: Row[] = data.units.map((u) => ({ id: u.id, name: u.name, pendingProofs: u.pendingProofs, openRequests: u.openRequests }));
    if (all && data.units.length > 1) {
      const sum = (k: "pendingProofs" | "openRequests") => rows.reduce((n, r) => n + r[k], 0);
      rows.push({ id: "all", name: t("home.coordinator.allUnits"), pendingProofs: sum("pendingProofs"), openRequests: sum("openRequests"), total: true });
    }
    const columns: Column<Row>[] = [
      { key: "unit", label: t("home.coordinator.unit"), render: (r) => (r.total ? <strong>{r.name}</strong> : r.name) },
      { key: "proofs", label: t("home.coordinator.proofs"), numeric: true, render: (r) => shortcut(r, r.pendingProofs, "paymentProofs", "home.coordinator.openProofs") },
      { key: "requests", label: t("home.coordinator.requests"), numeric: true, render: (r) => shortcut(r, r.openRequests, "requests", "home.coordinator.openRequests") },
      { key: "total", label: t("home.coordinator.total"), numeric: true, render: (r) => <strong>{r.pendingProofs + r.openRequests}</strong> },
    ];
    body = (
      <>
        <PaymentCases showUnit onResolved={reload} />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label={t("home.coordinator.activeStudents")} value={data.activeStudents} note={split((u) => String(u.activeStudents))} />
          <Stat label={t("home.coordinator.received")} value={formatCurrency(data.receivedCents)} note={split((u) => formatCurrency(u.receivedCents))} tone="ok" />
          <Stat label={t("home.coordinator.receivable")} value={formatCurrency(data.receivableCents)} note={t("home.coordinator.receivableNote")} />
          <Stat
            label={t("home.coordinator.overdue")}
            value={formatCurrency(data.overdueCents)}
            tone="danger"
            note={
              data.overdueCount > 0 ? (
                <Link to={hrefOf("overdue")} className="underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {t("home.coordinator.overdueCount", { count: data.overdueCount })}
                </Link>
              ) : (
                t("home.coordinator.overdueNone")
              )
            }
          />
        </div>
        <Section title={t("home.coordinator.pendings")} heading="h2">
          <DataTable columns={columns} rows={rows} rowKey={(r) => r.id} order="" onOrder={() => {}} />
        </Section>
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
