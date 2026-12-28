import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useParams } from "react-router";
import { Section } from "@/components/Card";
import { useSession } from "@/features/auth/SessionProvider";
import { GettingStartedList } from "@/features/home/GettingStartedCard";
import { EnterSupportButton } from "@/features/support/SupportMode";
import { PlatformOrganizationActions } from "./PlatformOrganizationActions";
import { PlatformOrganizationFeatures } from "./PlatformOrganizationFeatures";
import { useScreenTrail } from "@/components/layout/screenTrail";
import { DataTable, type Column } from "@/components/query/DataTable";
import { useListTo } from "@/components/query/useListTo";
import { BackAction, EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui/page-header";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";
import { routeById } from "@/routes";
import { usePlatformOrganization, type PaymentAccountState, type PlatformOrganizationDetail } from "./usePlatformOrganization";

type Unit = PlatformOrganizationDetail["units"][number];
type Person = PlatformOrganizationDetail["people"][number];
type Invoice = PlatformOrganizationDetail["invoices"][number];

const dash = (t: TFunction) => t("format.empty");
const when = (v: string | null, t: TFunction) => (v ? formatDateTime(v) : dash(t));
const lastAccess = (v: string | null, t: TFunction) => (v ? formatDateTime(v) : t("platform.organizations.noAccessRecord"));
const day = (v: string | null, t: TFunction) => (v ? formatDate(v) : dash(t));
const money = (kind: "PERCENT" | "FIXED", value: number, t: TFunction) => (kind === "PERCENT" ? t("platform.organization.discount.percent", { value }) : formatCurrency(value));

function Fields({ children }: { children: ReactNode }) {
  return <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{children}</dl>;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="break-words text-sm">{children}</dd>
    </div>
  );
}

const paymentBadge = (t: TFunction, state: PaymentAccountState, since: string | null) => (
  <span className="flex flex-col gap-1">
    <Badge tone={state === "CONNECTED" ? "ok" : state === "DISCONNECTED" ? "danger" : "neutral"} className="self-start">
      {t(`platform.organizations.paymentAccount.${state}`)}
    </Badge>
    {since && <span className="text-xs text-muted-foreground">{t("platform.organizations.paymentAccount.since", { date: formatDate(since) })}</span>}
  </span>
);

const unitColumns = (t: TFunction): Column<Unit>[] => [
  { key: "name", label: t("platform.organization.units.columns.name"), render: (u) => <span className="break-words font-medium">{u.name}</span> },
  { key: "city", label: t("platform.organization.units.columns.city"), render: (u) => u.city ?? dash(t) },
  { key: "state", label: t("platform.organization.units.columns.state"), render: (u) => <Badge tone={u.active ? "ok" : "neutral"}>{t(u.active ? "platform.organization.units.active" : "platform.organization.units.inactive")}</Badge> },
  { key: "paymentAccount", label: t("platform.organization.units.columns.paymentAccount"), render: (u) => paymentBadge(t, u.paymentAccount.state, u.paymentAccount.since) },
  { key: "administrators", label: t("platform.organization.units.columns.administrators"), render: (u) => (u.administrators.length ? u.administrators.join(", ") : dash(t)) },
];

const personColumns = (t: TFunction): Column<Person>[] => [
  { key: "name", label: t("platform.organization.people.columns.name"), render: (p) => <span className="break-words font-medium">{p.name ?? t("platform.organization.people.unnamed")}</span> },
  { key: "role", label: t("platform.organization.people.columns.role"), render: (p) => t(`platform.organization.people.roles.${p.role}`) },
  { key: "status", label: t("platform.organization.people.columns.status"), render: (p) => <Badge tone={p.status === "ACTIVE" ? "ok" : "neutral"}>{t(`platform.organization.people.statuses.${p.status}`)}</Badge> },
  { key: "lastAccess", label: t("platform.organization.people.columns.lastAccess"), render: (p) => lastAccess(p.lastAccessAt, t) },
  { key: "units", label: t("platform.organization.people.columns.units"), render: (p) => (p.units.length ? p.units.join(", ") : dash(t)) },
  { key: "seats", label: t("platform.organization.people.columns.seats"), numeric: true, render: (p) => p.seats },
];

const invoiceColumns = (t: TFunction): Column<Invoice>[] => [
  { key: "cycle", label: t("platform.organization.invoices.columns.cycle"), render: (i) => t("platform.organization.subscription.cycleValue", { start: formatDate(i.cycleStart), end: formatDate(i.cycleEnd) }) },
  { key: "due", label: t("platform.organization.invoices.columns.due"), render: (i) => formatDate(i.dueDate) },
  { key: "base", label: t("platform.organization.invoices.columns.base"), numeric: true, render: (i) => formatCurrency(i.baseCents) },
  { key: "seats", label: t("platform.organization.invoices.columns.seats"), numeric: true, render: (i) => i.seats },
  { key: "discount", label: t("platform.organization.invoices.columns.discount"), numeric: true, render: (i) => formatCurrency(i.discountCents) },
  { key: "total", label: t("platform.organization.invoices.columns.total"), numeric: true, render: (i) => formatCurrency(i.totalCents) },
  { key: "status", label: t("platform.organization.invoices.columns.status"), render: (i) => <StatusBadge status={i.status} label={t(`platform.organization.invoices.statuses.${i.status}`)} /> },
  { key: "paidAt", label: t("platform.organization.invoices.columns.paidAt"), render: (i) => when(i.paidAt, t) },
  { key: "method", label: t("platform.organization.invoices.columns.method"), render: (i) => (i.paymentMethod ? t(`platform.organization.invoices.methods.${i.paymentMethod}`) : dash(t)) },
];

function Table<T>({ columns, rows, rowKey, empty }: { columns: Column<T>[]; rows: T[]; rowKey: (r: T) => string; empty: string }) {
  return rows.length === 0 ? <p className="text-sm text-muted-foreground">{empty}</p> : <DataTable columns={columns} rows={rows} rowKey={rowKey} order="" onOrder={() => {}} />;
}

function Detail({ id, d, role, reload }: { id: string; d: PlatformOrganizationDetail; role: "OWNER" | "SUPPORT"; reload: () => void }) {
  const { t } = useTranslation();
  const o = d.organization;
  const s = d.subscription;
  const x = d.activeDiscount;
  return (
    <>
      <PageHeader title={o.name} actions={
        <>
          {o.risk.atRisk && <Badge tone="danger">{t("platform.organizations.risk.badge")}</Badge>}
          <EnterSupportButton organizationId={id} />
        </>
      } />
      <Section title={t("platform.organization.data.title")} heading="h2">
        <Fields>
          <Field label={t("platform.organization.data.coordinator")}>{o.coordinatorName ?? dash(t)}</Field>
          <Field label={t("platform.organization.data.city")}>{o.city ?? dash(t)}</Field>
          <Field label={t("platform.organization.data.document")}>{d.document ? t(`platform.organization.data.documentKind.${d.document.kind}`, { value: d.document.masked }) : dash(t)}</Field>
          <Field label={t("platform.organization.data.joined")}>{formatDate(o.joinedAt)}</Field>
          <Field label={t("platform.organization.data.lastAccess")}>{lastAccess(o.lastAccessAt, t)}</Field>
          <Field label={t("platform.organization.data.paymentAccount")}>{paymentBadge(t, o.paymentAccount.state, o.paymentAccount.since)}</Field>
          <Field label={t("platform.organization.data.risk")}>{o.risk.atRisk ? o.risk.reasons.map((r) => t(`platform.organizations.risk.reasons.${r}`)).join(" · ") : t("platform.organization.data.healthy")}</Field>
        </Fields>
      </Section>
      <GettingStartedList title={t("home.gettingStarted.title")} steps={d.gettingStarted} />
      <Section title={t("platform.organization.units.title")} heading="h2">
        <Table columns={unitColumns(t)} rows={d.units} rowKey={(u) => u.name} empty={t("platform.organization.units.empty")} />
      </Section>
      <Section title={t("platform.organization.people.title")} heading="h2">
        <p className="mb-2 text-sm text-muted-foreground">{o.seatsPeak === null ? t("platform.organization.people.seatsNoPeak", { now: o.seatsNow }) : t("platform.organization.people.seats", { now: o.seatsNow, peak: o.seatsPeak })}</p>
        <Table columns={personColumns(t)} rows={d.people} rowKey={(p) => `${p.role}-${p.name}-${p.status}`} empty={t("platform.organization.people.empty")} />
      </Section>
      <Section title={t("platform.organization.subscription.title")} heading="h2">
        {s === null ? (
          <p className="text-sm text-muted-foreground">{t("platform.organization.subscription.empty")}</p>
        ) : (
          <Fields>
            <Field label={t("platform.organization.subscription.status")}>
              <StatusBadge status={s.status} label={t(`platform.organizations.status.${s.status}`)} />
            </Field>
            <Field label={t("platform.organization.subscription.cycle")}>{t("platform.organization.subscription.cycleValue", { start: formatDate(s.cycleStart), end: formatDate(s.cycleEnd) })}</Field>
            <Field label={t("platform.organization.subscription.courtesyUntil")}>{day(s.courtesyUntil, t)}</Field>
            <Field label={t("platform.organization.subscription.cancelRequestedAt")}>{when(s.cancelRequestedAt, t)}</Field>
            <Field label={t("platform.organization.subscription.seats")}>{s.seatsPeak === null ? t("platform.organizations.seatsNoPeak", { now: s.seatsNow }) : t("platform.organizations.seats", { now: s.seatsNow, peak: s.seatsPeak })}</Field>
            <Field label={t("platform.organization.subscription.invoice")}>{s.invoiceCents === null ? dash(t) : formatCurrency(s.invoiceCents)}</Field>
          </Fields>
        )}
      </Section>
      <Section title={t("platform.organization.discount.title")} heading="h2">
        <Fields>
          <Field label={t("platform.organization.discount.active")}>
            {x === null ? (
              <span className="text-muted-foreground">{t("platform.organization.discount.none")}</span>
            ) : (
              <>
                {money(x.kind, x.value, t)} · {x.cyclesTotal === null ? t("platform.organization.discount.noEnd", { used: x.cyclesUsed }) : t("platform.organization.discount.cycles", { used: x.cyclesUsed, total: x.cyclesTotal })} · {t(`platform.organization.discount.source.${x.source}`)}
              </>
            )}
          </Field>
          <Field label={t("platform.organization.discount.coupon")}>
            {d.coupon === null ? (
              <span className="text-muted-foreground">{t("platform.organization.discount.couponNone")}</span>
            ) : (
              <>
                {t("platform.organization.discount.couponValue", { code: d.coupon.code, value: money(d.coupon.kind, d.coupon.value, t) })} · {d.coupon.cyclesTotal === null ? t("platform.organization.discount.couponNoEnd") : t("platform.organization.discount.couponCycles", { count: d.coupon.cyclesTotal })}
              </>
            )}
          </Field>
        </Fields>
      </Section>
      <Section title={t("platform.organization.invoices.title")} heading="h2">
        <Table columns={invoiceColumns(t)} rows={d.invoices} rowKey={(i) => i.cycleStart} empty={t("platform.organization.invoices.empty")} />
      </Section>
      <PlatformOrganizationFeatures id={id} role={role} detail={d} reload={reload} />
      <PlatformOrganizationActions id={id} role={role} detail={d} reload={reload} />
    </>
  );
}

// RF-PNL-03: Plataforma › Organizações › Nome. Ficha só de consulta, em blocos, com dados da organização e nunca de alunos (RN-PNL-01); a moldura é da rota-pai (PlatformShell).
export function PlatformOrganizationPage() {
  const { t } = useTranslation();
  const { id = "" } = useParams();
  const api = usePlatformOrganization(id);
  const { state } = useSession();
  const role = (state.status === "ready" && state.session.platform?.role) || "SUPPORT";
  const list = useListTo(routeById("platformOrganizations").path);
  useScreenTrail({ list, parts: [{ label: api.data?.organization.name ?? t("platform.organization.trail") }] });
  let body;
  if (api.status === "loading") body = <LoadingState variant="card" />;
  else if (api.status === "forbidden") body = <ForbiddenState variant="card" />;
  else if (api.status === "notFound") body = <EmptyState title={t("platform.organization.notFoundTitle")} text={t("platform.organization.notFoundText")} action={<BackAction to={list} label={t("states.backToList")} />} />;
  else if (!api.data) body = <ErrorState variant="card" onRetry={api.reload} />;
  else body = <Detail id={id} d={api.data} role={role} reload={api.reload} />;
  return <div className="flex flex-col gap-4">{body}</div>;
}
