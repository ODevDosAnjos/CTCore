import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router";
import type { TFunction } from "i18next";
import type { Column } from "@/components/query/DataTable";
import { ListPage } from "@/components/query/ListPage";
import { RowCard } from "@/components/query/RowCard";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { useSession } from "@/features/auth/SessionProvider";
import { formatCurrency, formatDate } from "@/lib/format";
import { hrefOf } from "@/routes";
import { PlatformAccountRecoveryDialog } from "./PlatformAccountRecoveryDialog";
import { fetchPlatformOrganizations, type PlatformOrganizationRow } from "./usePlatformOrganizations";

const QUICK = ["OVERDUE", "COURTESY", "NO_ACCESS", "INCOMPLETE", "AT_RISK"] as const;
// Chave da contagem no contrato para cada filtro rápido.
const COUNT_KEY = { OVERDUE: "overdue", COURTESY: "courtesy", NO_ACCESS: "noAccess", INCOMPLETE: "incomplete", AT_RISK: "atRisk" } as const;

const empty = (t: TFunction) => t("format.empty");

const risk = (t: TFunction, r: PlatformOrganizationRow) =>
  r.risk.atRisk && (
    <span className="flex flex-col gap-1">
      <Badge tone="danger" className="self-start">
        {t("platform.organizations.risk.badge")}
      </Badge>
      <span className="text-xs font-normal text-muted-foreground">{r.risk.reasons.map((x) => t(`platform.organizations.risk.reasons.${x}`)).join(" · ")}</span>
    </span>
  );

const link = (r: PlatformOrganizationRow, search: string) => ({ to: hrefOf("platformOrganization", { id: r.id }) + search });

const columns = (t: TFunction, search: string): Column<PlatformOrganizationRow>[] => [
  {
    key: "name",
    label: t("platform.organizations.columns.name"),
    sortable: true,
    render: (r) => (
      <span className="flex flex-col gap-1">
        <Link {...link(r, search)} className="inline-flex min-h-11 min-w-0 items-center break-words font-bold">
          {r.name}
        </Link>
        {risk(t, r)}
      </span>
    ),
  },
  { key: "coordinator", label: t("platform.organizations.columns.coordinator"), render: (r) => r.coordinatorName ?? empty(t) },
  { key: "city", label: t("platform.organizations.columns.city"), render: (r) => r.city ?? empty(t) },
  { key: "units", label: t("platform.organizations.columns.units"), numeric: true, render: (r) => r.units },
  {
    key: "seatsNow",
    label: t("platform.organizations.columns.seats"),
    sortable: true,
    numeric: true,
    render: (r) => (r.seatsPeak === null ? t("platform.organizations.seatsNoPeak", { now: r.seatsNow }) : t("platform.organizations.seats", { now: r.seatsNow, peak: r.seatsPeak })),
  },
  {
    key: "discount",
    label: t("platform.organizations.columns.discount"),
    render: (r) => (r.discount === null ? empty(t) : r.discount.kind === "PERCENT" ? t("platform.organizations.discountPercent", { value: r.discount.value }) : formatCurrency(r.discount.value)),
  },
  { key: "invoiceCents", label: t("platform.organizations.columns.invoice"), sortable: true, numeric: true, render: (r) => (r.invoiceCents === null ? empty(t) : formatCurrency(r.invoiceCents)) },
  {
    key: "status",
    label: t("platform.organizations.columns.status"),
    render: (r) => (r.subscriptionStatus === null ? empty(t) : <StatusBadge status={r.subscriptionStatus} label={t(`platform.organizations.status.${r.subscriptionStatus}`)} />),
  },
  {
    key: "paymentAccount",
    label: t("platform.organizations.columns.paymentAccount"),
    render: (r) => (
      <span className="flex flex-col gap-1">
        <Badge tone={r.paymentAccount.state === "CONNECTED" ? "ok" : r.paymentAccount.state === "DISCONNECTED" ? "danger" : "neutral"}>{t(`platform.organizations.paymentAccount.${r.paymentAccount.state}`)}</Badge>
        {r.paymentAccount.since && <span className="text-xs text-muted-foreground">{t("platform.organizations.paymentAccount.since", { date: formatDate(r.paymentAccount.since) })}</span>}
      </span>
    ),
  },
  { key: "lastAccessAt", label: t("platform.organizations.columns.lastAccess"), sortable: true, render: (r) => (r.lastAccessAt ? formatDate(r.lastAccessAt) : t("platform.organizations.noAccessRecord")) },
  { key: "joinedAt", label: t("platform.organizations.columns.joined"), sortable: true, render: (r) => formatDate(r.joinedAt) },
];

const card = (t: TFunction, search: string) => (r: PlatformOrganizationRow) => (
  <RowCard
    title={
      <Link {...link(r, search)} className="inline-flex min-h-11 items-center font-bold">
        {r.name}
      </Link>
    }
    meta={
      <>
        <span>{[r.coordinatorName, r.city].filter(Boolean).join(" · ") || empty(t)}</span>
        <span>{r.seatsPeak === null ? t("platform.organizations.seatsNoPeak", { now: r.seatsNow }) : t("platform.organizations.seats", { now: r.seatsNow, peak: r.seatsPeak })}</span>
        {r.risk.atRisk && <span>{r.risk.reasons.map((x) => t(`platform.organizations.risk.reasons.${x}`)).join(" · ")}</span>}
      </>
    }
    badge={r.risk.atRisk ? <Badge tone="danger">{t("platform.organizations.risk.badge")}</Badge> : r.subscriptionStatus ? <StatusBadge status={r.subscriptionStatus} label={t(`platform.organizations.status.${r.subscriptionStatus}`)} /> : undefined}
  />
);

// RF-PNL-02: Plataforma › Organizações. Lista paginada com busca, filtro rápido com contagem e ordem no endereço (RNF-27); só dados da organização (RN-PNL-01).
// O nome da linha abre a ficha (RF-PNL-03), levando a consulta no endereço para a trilha voltar à lista como estava. A moldura é da rota-pai (PlatformShell).
export function PlatformOrganizationsPage() {
  const { t } = useTranslation();
  const { search } = useLocation();
  const { state } = useSession();
  // RF-PNL-14: só o Dono recupera o acesso de uma conta (o servidor é a barreira).
  const owner = state.status === "ready" && state.session.platform?.role === "OWNER";
  const [recovering, setRecovering] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <ListPage
        cacheKey="platform-organizations"
        header={() => (
          <PageHeader
            title={t("platform.organizations.title")}
            actions={
              owner && (
                <Button variant="secondary" onClick={() => setRecovering(true)}>
                  {t("platform.recovery.open")}
                </Button>
              )
            }
          />
        )}
        searchPlaceholder={t("platform.organizations.search")}
        cards={card(t, search)}
        columns={columns(t, search)}
        fetchPage={fetchPlatformOrganizations}
        rowKey={(r) => r.id}
        filterKeys={["filter"]}
        texts={{ emptyTitle: t("platform.organizations.emptyTitle"), emptyText: t("platform.organizations.emptyText") }}
        quick={({ get, set, counts }) => ({
          label: t("platform.organizations.quick.label"),
          value: get("filter"),
          options: QUICK.map((id) => ({ id, name: t(`platform.organizations.quick.${id}`), count: counts?.[COUNT_KEY[id]] })),
          onChange: (id) => set("filter", id),
          onClear: () => set("filter", ""),
        })}
      />
      {recovering && <PlatformAccountRecoveryDialog onClose={() => setRecovering(false)} />}
    </div>
  );
}
