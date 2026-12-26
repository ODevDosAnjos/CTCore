import { useCallback, useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Banner } from "@/components/ui/banner";

import { PageHeader } from "@/components/ui/page-header";
import { ListPage } from "@/components/query/ListPage";
import { ListTabs } from "@/components/query/ListTabs";
import { useTabParam } from "@/components/ui/useTabParam";
import { useSession } from "@/features/auth/SessionProvider";
import { EmailList } from "@/features/emails/EmailList";
import { useOptionalPermissions } from "@/features/permissions/usePermissions";
import { RowMenu } from "@/components/query/RowMenu";
import { RowCard } from "@/components/query/RowCard";
import type { Column } from "@/components/query/DataTable";
import { useSelectedUnit, useUnitScope } from "@/features/units/UnitScopeProvider";
import { formatDate, formatTime } from "@/lib/format";
import { hrefOf } from "@/routes";
import { useAnnouncementSections } from "./AnnouncementFilters";
import { CancelAnnouncementDialog } from "./CancelAnnouncementDialog";
import type { AnnouncementItem } from "./types";
import { fetchAnnouncements, useDailyLimit } from "./useAnnouncements";

const DEFAULT_LIMIT = 20;

function useCells() {
  const { t } = useTranslation();
  const day = (iso: string) => formatDate(iso).slice(0, 5);
  return {
    target: (a: AnnouncementItem) => t(`announcements.targetList.${a.target.kind}`, { name: a.target.name }),
    // Linha de apoio do cartão: a turma pelo nome; os demais destinos pelo texto da lista.
    cardTarget: (a: AnnouncementItem) => (a.target.kind === "CLASS" && a.target.name ? a.target.name : t(`announcements.targetList.${a.target.kind}`, { name: a.target.name })),
    date: (a: AnnouncementItem) => day(a.date),
    time: (a: AnnouncementItem) => formatTime(a.date),
    cardDate: (a: AnnouncementItem) => (a.status === "SCHEDULED" ? t("announcements.dateScheduledMobile", { date: day(a.date), time: formatTime(a.date).replace("h00", "h") }) : day(a.date)),
    recipients: (a: AnnouncementItem) => (a.recipients === null ? t("format.empty") : String(a.recipients)),
    // D2: o percentual é reads / recipients arredondado, calculado aqui; no agendado, traço.
    reads: (a: AnnouncementItem) => (a.status === "SCHEDULED" || !a.recipients ? t("format.empty") : t("announcements.readsPercent", { count: a.reads, percent: Math.round((a.reads / a.recipients) * 100) })),
    cardReads: (a: AnnouncementItem) => t("announcements.readsOf", { reads: a.reads, total: a.recipients ?? 0 }),
  };
}

// RNF-51 (issue 658, D1): as ações do agendado ficam no menu "⋯" ("Editar" quando o servidor deixa, issue 1112, e "Cancelar" em vermelho); o enviado não tem menu.
function RowActions({ row, onCancel }: { row: AnnouncementItem; onCancel: (a: AnnouncementItem) => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  if (row.status !== "SCHEDULED") return null;
  return (
    <RowMenu
      label={t("announcements.menuLabel", { title: row.title })}
      always
      actions={[
        ...(row.editable ? [{ key: "edit", label: t("announcements.edit.action"), onSelect: () => navigate(hrefOf("editAnnouncement", { id: row.id })) }] : []),
        { key: "cancel", label: t("announcements.cancel.action"), danger: true, onSelect: () => onCancel(row) },
      ]}
    />
  );
}

function Card({ row, onCancel }: { row: AnnouncementItem; onCancel: (a: AnnouncementItem) => void }) {
  const { t } = useTranslation();
  const cells = useCells();
  const line = [cells.cardTarget(row), cells.cardDate(row), row.status === "SCHEDULED" ? (row.author ?? t("format.system")) : cells.cardReads(row)];
  return (
    <RowCard
      title={
        <span className="flex flex-col gap-1.5">
          <span className="flex flex-wrap gap-1.5">
            <Badge tone="neutral">{t(`announcements.types.${row.type}`)}</Badge>
            <StatusBadge status={row.status} label={t(`announcements.status.${row.status}`)} />
          </span>
          <span className="font-semibold">{row.title}</span>
        </span>
      }
      meta={<span>{line.join(" · ")}</span>}
      action={<RowActions row={row} onCancel={onCancel} />}
    />
  );
}

function Content({ tabs }: { tabs: ReactNode }) {
  const { t } = useTranslation();
  const cells = useCells();
  const [cancelling, setCancelling] = useState<AnnouncementItem | null>(null);
  const [version, setVersion] = useState(0);
  // A contagem do dia é da unidade escolhida na barra; em "todas as unidades" não há contagem.
  const scope = useUnitScope();
  const { unitId } = useSelectedUnit();
  const sections = useAnnouncementSections(!unitId);
  const unitName = scope.units.find((u) => u.id === unitId)?.name;
  const daily = useDailyLimit(unitId);
  const limit = daily?.unit.limit ?? DEFAULT_LIMIT;
  const used = daily?.unit.used ?? 0;
  const full = used >= limit;
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  const columns: Column<AnnouncementItem>[] = [
    { key: "date", label: t("announcements.columns.date"), sortable: true, render: cells.date },
    { key: "time", label: t("announcements.columns.time"), render: cells.time },
    { key: "target", label: t("announcements.columns.target"), render: cells.target },
    {
      key: "title",
      label: t("announcements.columns.title"),
      sortable: true,
      render: (a) => (
        <>
          <span className="font-semibold">{a.title}</span>
          {a.pinnedUntil && <span className="ml-2 text-xs text-muted-foreground">{t("announcements.pinnedUntil", { date: formatDate(a.pinnedUntil).slice(0, 5) })}</span>}
        </>
      ),
    },
    { key: "type", label: t("announcements.columns.type"), sortable: true, render: (a) => <Badge tone="neutral">{t(`announcements.types.${a.type}`)}</Badge> },
    { key: "author", label: t("announcements.columns.author"), render: (a) => a.author ?? t("format.system") },
    {
      key: "status",
      label: t("announcements.columns.status"),
      render: (a) => <StatusBadge status={a.status} label={t(`announcements.status.${a.status}`)} />,
    },
    { key: "recipients", label: t("announcements.columns.recipients"), render: cells.recipients },
    { key: "reads", label: t("announcements.columns.reads"), render: cells.reads },
    { key: "actions", label: t("announcements.columns.actions"), hideLabel: true, render: (a) => <RowActions row={a} onCancel={setCancelling} /> },
  ];

  const reason = t("announcements.limitReason", { limit });
  const newButton = full ? (
    <Button type="button" disabled disabledReason={reason} className="min-h-11" aria-label={t("announcements.newActionLabel")}>
      <Plus aria-hidden="true" />
      {t("announcements.newAction")}
    </Button>
  ) : (
    <Button asChild className="min-h-11">
      <Link to="/operacao/comunicados/novo" aria-label={t("announcements.newActionLabel")}>
        <Plus aria-hidden="true" />
        {t("announcements.newAction")}
      </Link>
    </Button>
  );
  const emptyAction = full ? undefined : newButton;

  const left = limit - used;
  const subtitle = unitName && left > 0 && left <= 5 ? t("announcements.subtitleUsed", { used, limit }) : undefined;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("announcements.title")} subtitle={subtitle} />
      {tabs}
      {full && unitName && <Banner tone="warn">{t("announcements.limitBanner", { unit: unitName, limit })}</Banner>}
      <ListPage
        cacheKey="announcements"
        primaryAction={newButton}
        key={version}
        columns={columns}
        fetchPage={fetchAnnouncements}
        rowKey={(a) => a.id}
        pagerOnlyIfNeeded
        filterKeys={["from", "to", "authorId", "unitId", "modalityId", "classId", "type"]}
        search={false}
        sections={sections}
        period
        emptyAction={emptyAction}
        texts={{ emptyTitle: t("announcements.emptyTitle"), emptyText: t("announcements.emptyText"), noResultTitle: t("announcements.noResultTitle"), noResultText: t("announcements.noResultText") }}
        cards={(a) => <Card row={a} onCancel={setCancelling} />}
      />
      {cancelling && <CancelAnnouncementDialog announcement={cancelling} onClose={() => setCancelling(null)} onDone={reload} />}
    </div>
  );
}

// RF-COM-01: lista de comunicados da gestão; a barreira de dados é o servidor (403 vira "sem permissão" na lista).
export function AnnouncementsPage() {
  const { t } = useTranslation();
  const { state } = useSession();
  const role = state.status === "ready" ? state.session.links.find((l) => l.id === state.session.activeLinkId)?.role : undefined;
  const permissions = useOptionalPermissions()?.permissions;
  // RF-COM-04: a aba Envios é só do Coordenador e do Administrador com a permissão de comunicados; o servidor confere.
  const canSee = (role === "COORDINATOR" || role === "ADMINISTRATOR") && !!permissions && permissions.ANNOUNCEMENTS !== "NONE";
  const ids = canSee ? ["comunicados", "envios"] : ["comunicados"];
  const [tab, setTab] = useTabParam(ids);
  const tabs = <ListTabs label={t("announcements.tabsLabel")} active={tab} onSelect={setTab} tabs={ids.map((id) => ({ id, label: t(`announcements.tabs.${id}`) }))} />;
  if (tab !== "envios") return <Content tabs={tabs} />;
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("announcements.title")} />
      {tabs}
      <EmailList path="/emails" />
    </div>
  );
}
