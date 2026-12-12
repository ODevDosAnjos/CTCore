import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Section } from "@/components/Card";
import { DataTable, type Column } from "@/components/query/DataTable";
import { RelativeDate } from "@/components/RelativeDate";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui/page-header";
import { api, ApiError } from "@/lib/api";
import { formatCurrency } from "@/lib/format";
import { hrefOf } from "@/routes";

/** Espelha SettingsOverview do OpenAPI (RF-ORG-10). */
type Ref = { id: string; name: string };
export type OverviewUnit = Ref & {
  shortName: string;
  administratorCount: number;
  enrollmentFeeEnabled: boolean;
  enrollmentFeeCents: number;
  dueDay: number;
  remindersOn: number;
  directoryEnabled: boolean;
  linksOn: number;
  portalRequestsOn: number;
  trialLimit: number;
  teacherPermissionsOn: number;
  modalities: Ref[];
};
export type OverviewPerson = { linkId: string; name: string | null; role: "COORDINATOR" | "ADMINISTRATOR"; units: Ref[]; twoFactorEnabled: boolean; lastAccessAt: string | null };
export type Overview = { units: OverviewUnit[]; people: OverviewPerson[] | null };
type Loaded = { tick: number; view?: Overview; forbidden?: boolean };

const LINK = "inline-flex min-h-11 items-center underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const noop = () => {};

// Linha do quadro por unidade: rótulo, aba onde se altera (D7) e valor formatado.
type Row = { key: string; tab: string; value: (u: OverviewUnit) => string };

function UnitsTable({ units, coordinator }: { units: OverviewUnit[]; coordinator: boolean }) {
  const { t } = useTranslation();
  const count = (on: number, total: number) => t("settingsOverview.values.count", { on, total });
  const yesNo = (v: boolean) => t(v ? "settingsOverview.values.yes" : "settingsOverview.values.no");
  // D2: Mercado Pago, meios de pagamento e Pix na chave entram com a issue 97.
  const rows: Row[] = [
    { key: "fee", tab: "payments", value: (u) => (u.enrollmentFeeEnabled ? formatCurrency(u.enrollmentFeeCents) : t("settingsOverview.values.noFee")) },
    { key: "dueDay", tab: "payments", value: (u) => t("settingsOverview.values.dueDay", { day: u.dueDay }) },
    { key: "reminders", tab: "reminders", value: (u) => count(u.remindersOn, 4) },
    { key: "directory", tab: "links", value: (u) => yesNo(u.directoryEnabled) },
    { key: "links", tab: "links", value: (u) => count(u.linksOn, 2) },
    { key: "portalRequests", tab: "links", value: (u) => count(u.portalRequestsOn, 3) },
    { key: "trialLimit", tab: "links", value: (u) => String(u.trialLimit) },
    { key: "teacher", tab: "teacher", value: (u) => count(u.teacherPermissionsOn, 5) },
    { key: "modalities", tab: "data", value: (u) => (u.modalities.length ? u.modalities.map((m) => m.name).join(", ") : t("settingsOverview.values.none")) },
  ];
  const warning = <Badge tone="warn">{t("settingsOverview.units.noAdministrator")}</Badge>;
  const columns: Column<Row>[] = [
    { key: "setting", label: t("settingsOverview.units.setting"), render: (r) => t(`settingsOverview.rows.${r.key}`) },
    ...units.map(
      (u): Column<Row> => ({
        key: u.id,
        label: u.name,
        header: (
          <span className="flex flex-col items-start gap-1">
            <span>{u.name}</span>
            {u.administratorCount === 0 &&
              (coordinator ? (
                <Link to={hrefOf("administrators")} className={LINK}>
                  {warning}
                </Link>
              ) : (
                warning
              ))}
          </span>
        ),
        render: (r) => (
          <Link to={`${hrefOf("unitSettings", { id: u.id })}?aba=${r.tab}`} className={LINK}>
            {r.value(u)}
          </Link>
        ),
      }),
    ),
  ];
  return <DataTable stickyFirst columns={columns} rows={rows} rowKey={(r) => r.key} order="" onOrder={noop} />;
}

function PeopleTable({ people }: { people: OverviewPerson[] }) {
  const { t } = useTranslation();
  // D7: na linha do Administrador, nome, papel e unidades levam a Administradores; a do Coordenador não tem link.
  const toAdmins = (p: OverviewPerson, content: ReactNode) =>
    p.role === "ADMINISTRATOR" ? (
      <Link to={hrefOf("administrators")} className={LINK}>
        {content}
      </Link>
    ) : (
      content
    );
  const columns: Column<OverviewPerson>[] = [
    { key: "name", label: t("settingsOverview.people.name"), render: (p) => toAdmins(p, <span className="font-medium">{p.name ?? t("format.empty")}</span>) },
    { key: "role", label: t("settingsOverview.people.role"), render: (p) => toAdmins(p, t(`settingsOverview.people.roles.${p.role}`)) },
    {
      key: "units",
      label: t("settingsOverview.people.units"),
      render: (p) => toAdmins(p, p.role === "COORDINATOR" ? t("settingsOverview.people.allUnits") : p.units.map((u) => u.name).join(", ")),
    },
    {
      key: "twoFactor",
      label: t("settingsOverview.people.twoFactor"),
      render: (p) => {
        const value = p.twoFactorEnabled ? t("settingsOverview.people.on") : <Badge tone="warn">{t("settingsOverview.people.off")}</Badge>;
        return p.role === "ADMINISTRATOR" ? (
          <Link to={`${hrefOf("dataSecurity")}?aba=duas-etapas`} className={LINK}>
            {value}
          </Link>
        ) : (
          value
        );
      },
    },
    {
      key: "lastAccess",
      label: t("settingsOverview.people.lastAccess"),
      render: (p) => (p.lastAccessAt ? <RelativeDate value={p.lastAccessAt} /> : t("settingsOverview.people.never")),
    },
  ];
  return <DataTable columns={columns} rows={people} rowKey={(p) => p.linkId} order="" onOrder={noop} />;
}

// RF-ORG-10: só leitura; cada célula leva à tela onde aquilo se altera. O servidor decide o alcance (403 e people nulo).
export function SettingsOverviewPage() {
  const { t } = useTranslation();
  const [tick, setTick] = useState(0);
  const [done, setDone] = useState<Loaded>();

  useEffect(() => {
    let alive = true;
    api<Overview>("/organization/overview").then(
      (view) => alive && setDone({ tick, view }),
      (e) => alive && setDone({ tick, forbidden: e instanceof ApiError && e.status === 403 }),
    );
    return () => {
      alive = false;
    };
  }, [tick]);

  const current = done?.tick === tick ? done : undefined;
  const body = !current ? (
    <LoadingState />
  ) : current.forbidden ? (
    <ForbiddenState />
  ) : !current.view ? (
    <ErrorState onRetry={() => setTick((n) => n + 1)} />
  ) : current.view.units.length === 0 ? (
    <EmptyState title={t("settingsOverview.units.empty")} />
  ) : (
    <>
      <Section heading="h2" title={t("settingsOverview.units.title")}>
        <UnitsTable units={current.view.units} coordinator={current.view.people !== null} />
      </Section>
      {current.view.people && (
        <Section heading="h2" title={t("settingsOverview.people.title")}>
          <PeopleTable people={current.view.people} />
        </Section>
      )}
    </>
  );
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("settingsOverview.title")} />
      {body}
    </div>
  );
}
