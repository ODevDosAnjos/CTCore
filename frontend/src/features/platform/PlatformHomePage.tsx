import { useTranslation } from "react-i18next";
import { Section } from "@/components/Card";
import { DataTable, type Column } from "@/components/query/DataTable";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { PageHeader } from "@/components/ui/page-header";
import { Stat } from "@/components/ui/stat";
import { DEFAULT_TZ, formatCurrency } from "@/lib/format";
import { usePlatformOverview, type PlatformAlert, type PlatformStep } from "./usePlatformOverview";

const number = (v: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(v);
const percent = (v: number) => new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 }).format(v / 100);
// "2026-11" → "11/2026"
const monthLabel = (m: string) => `${m.slice(5)}/${m.slice(0, 4)}`;

// RF-PNL-01: Plataforma › Início. Só números e nomes de organização (RN-PNL-01); a moldura é da rota-pai (PlatformShell).
export function PlatformHomePage({ now = () => new Date() }: { now?: () => Date }) {
  const { t } = useTranslation();
  const { status, data, reload } = usePlatformOverview();
  const date = now().toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric", timeZone: DEFAULT_TZ });

  let body;
  if (status === "forbidden") body = <ForbiddenState variant="card" />;
  else if (status === "idle" || status === "loading") body = <LoadingState variant="card" />;
  else if (status !== "ready" || !data) body = <ErrorState variant="card" onRetry={reload} />;
  else {
    const { revenue, funnel, usage, health, alerts } = data;
    const variation =
      revenue.variationPercent === null
        ? t("platform.home.revenue.variationNone")
        : t(revenue.variationPercent >= 0 ? "platform.home.revenue.variationUp" : "platform.home.revenue.variationDown", { value: percent(Math.abs(revenue.variationPercent)) });
    const columns: Column<PlatformStep>[] = [
      { key: "step", label: t("platform.home.funnel.columns.step"), render: (s) => t(`platform.home.funnel.steps.${s.key}`) },
      { key: "count", label: t("platform.home.funnel.columns.count"), numeric: true, render: (s) => number(s.count) },
      { key: "percent", label: t("platform.home.funnel.columns.percent"), numeric: true, render: (s) => percent(s.percent) },
    ];
    const alertText = (a: PlatformAlert) => t(`platform.home.alerts.texts.${a.kind}`, { name: a.organizationName, month: a.month ? monthLabel(a.month) : "", count: a.quantity ?? 0 });
    body = (
      <>
        <Section title={t("platform.home.revenue.title")} heading="h2">
          <div className="grid gap-3 sm:grid-cols-2">
            <Stat
              label={t("platform.home.revenue.forecast")}
              value={formatCurrency(revenue.forecastCents)}
              note={variation}
              tone={revenue.variationPercent === null ? "neutral" : revenue.variationPercent >= 0 ? "ok" : "danger"}
            />
            <Stat
              label={t("platform.home.revenue.paying")}
              value={number(revenue.payingOrganizations)}
              note={t("platform.home.revenue.movement", { signups: revenue.signups, cancellations: revenue.cancellations })}
            />
          </div>
        </Section>
        <Section title={t("platform.home.funnel.title", { days: funnel.periodDays })} heading="h2">
          <DataTable columns={columns} rows={funnel.steps} rowKey={(s) => s.key} order="" onOrder={() => {}} />
        </Section>
        <Section title={t("platform.home.usage.title")} heading="h2">
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label={t("platform.home.usage.activeOrganizations")} value={number(usage.activeOrganizations7d)} />
            <Stat label={t("platform.home.usage.activeStudents")} value={number(usage.activeStudents)} />
            <Stat label={t("platform.home.usage.paidCharges")} value={number(usage.paidChargesMonth)} />
          </div>
        </Section>
        <Section title={t("platform.home.health.title")} heading="h2">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label={t("platform.home.health.errors")} value={number(health.errorsPerHour)} note={t("platform.home.health.errorsNote")} />
            <Stat label={t("platform.home.health.emailQueue")} value={number(health.emailQueue)} note={t("platform.home.health.emailQueueNote", { count: health.emailQueue })} />
            <Stat label={t("platform.home.health.webhook")} value={number(health.webhookFailuresToday)} tone={health.webhookFailuresToday > 0 ? "warn" : "neutral"} />
            <Stat label={t("platform.home.health.divergences")} value={number(health.openDivergences)} tone={health.openDivergences > 0 ? "warn" : "neutral"} />
          </div>
        </Section>
        <Section title={t("platform.home.alerts.title")} heading="h2">
          {alerts.length === 0 ? (
            <EmptyState variant="card" title={t("platform.home.alerts.none")} text={t("platform.home.alerts.noneText")} />
          ) : (
            <ul className="flex flex-col gap-3">
              {alerts.map((a) => (
                <li key={`${a.kind}-${a.organizationName}-${a.occurredAt}`} className="flex flex-col gap-1">
                  <strong>{t(`platform.home.alerts.kinds.${a.kind}`)}</strong>
                  <span>{alertText(a)}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("platform.home.title")} subtitle={t("platform.home.subtitle", { date })} />
      {body}
    </div>
  );
}
