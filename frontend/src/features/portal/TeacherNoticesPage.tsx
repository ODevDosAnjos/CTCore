import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { fetchAnnouncements } from "@/features/announcements/useAnnouncements";
import type { AnnouncementItem } from "@/features/announcements/types";
import { NotificationGroups } from "@/features/notifications/NotificationList";
import { useNotificationPanel } from "@/features/notifications/useNotifications";
import { usePermissions } from "@/features/permissions/usePermissions";
import { ApiError } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { PortalHeading } from "./PortalHeading";
import { refreshPortalShell } from "./usePortalShell";

type Loaded = { tick: number; rows?: AnnouncementItem[]; forbidden?: boolean };

// Comunicados que o Professor vê (RN-COM-01): os que enviou e os das turmas dele; só leitura, a primeira página, mais recentes primeiro.
function useTeacherAnnouncements(enabled: boolean) {
  const [tick, setTick] = useState(0);
  const [done, setDone] = useState<Loaded>();
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    fetchAnnouncements({ q: "", pagina: 1, ordem: "", filtros: {}, tamanho: 25 }).then(
      (page) => alive && setDone({ tick, rows: page.rows }),
      (e) => alive && setDone({ tick, forbidden: e instanceof ApiError && e.status === 403 }),
    );
    return () => {
      alive = false;
    };
  }, [enabled, tick]);
  const current = done?.tick === tick ? done : undefined;
  const status = !current ? "loading" : current.rows ? "ready" : current.forbidden ? "forbidden" : "error";
  return { status, rows: current?.rows ?? [], retry: () => setTick((n) => n + 1) } as const;
}

function AnnouncementRow({ a }: { a: AnnouncementItem }) {
  const { t } = useTranslation();
  return (
    <li className="flex flex-col gap-1.5 px-4 py-3">
      <span className="flex flex-wrap gap-1.5">
        <Badge tone="neutral">{t(`announcements.types.${a.type}`)}</Badge>
        <StatusBadge status={a.status} label={t(`announcements.status.${a.status}`)} />
      </span>
      <span className="font-semibold">{a.title}</span>
      <span className="text-sm text-muted-foreground">
        {t(`announcements.targetList.${a.target.kind}`, { name: a.target.name })} · {formatDate(a.date)}
      </span>
    </li>
  );
}

const BOX = "overflow-hidden rounded-card border bg-card";

// issue 789 (R4, RN-NOT-03, RN-COM-01): Avisos do Professor. Duas partes: as notificações do vínculo (como no sino, com "Marcar todas como lidas") e os comunicados, só leitura.
// O contador fica só na aba; ler uma notificação pede a releitura da moldura para ele baixar na hora. A seção de comunicados some sem a permissão.
export function TeacherNoticesPage() {
  const { t } = useTranslation();
  const { permissions } = usePermissions();
  const withAnnouncements = !!permissions && permissions.ANNOUNCEMENTS !== "NONE";
  const panel = useNotificationPanel(true);
  const announcements = useTeacherAnnouncements(withAnnouncements);
  const [failed, setFailed] = useState(false);
  // Depois de enviar um comunicado com WhatsApp pelo grupo da turma, o link do grupo vem junto do redirecionamento.
  const groupLink = (useLocation().state as { sent?: { groupLink?: string | null } } | null)?.sent?.groupLink;
  const items = panel.data?.items ?? [];
  const unread = items.filter((n) => n.readAt === null).length;

  const markAll = () =>
    panel.readAll().then(
      () => {
        setFailed(false);
        refreshPortalShell();
      },
      () => setFailed(true),
    );

  let notifications;
  if (panel.status === "loading") notifications = <LoadingState />;
  else if (panel.status === "forbidden") notifications = <ForbiddenState />;
  else if (panel.status === "error") notifications = <ErrorState onRetry={panel.retry} />;
  else if (items.length === 0) notifications = <EmptyState title={t("notifications.empty.title")} text={t("notifications.empty.text")} />;
  else
    notifications = (
      <div className={BOX}>
        <NotificationGroups items={items} showUnit={false} onOpen={(n) => n.readAt === null && void panel.markRead(n.id).then(refreshPortalShell, () => setFailed(true))} />
        <p className="px-4 py-3 text-center text-xs text-muted-foreground">{t("notifications.retention")}</p>
      </div>
    );

  let notices;
  if (announcements.status === "loading") notices = <LoadingState />;
  else if (announcements.status === "forbidden") notices = <ForbiddenState />;
  else if (announcements.status === "error") notices = <ErrorState onRetry={announcements.retry} />;
  else if (announcements.rows.length === 0) notices = <EmptyState title={t("teacherNotices.announcements.emptyTitle")} text={t("teacherNotices.announcements.emptyText")} />;
  else
    notices = (
      <ul aria-label={t("teacherNotices.announcements.listLabel")} className={`${BOX} divide-y`}>
        {announcements.rows.map((a) => (
          <AnnouncementRow key={a.id} a={a} />
        ))}
      </ul>
    );

  return (
    <div className="flex flex-col gap-6">
      <PortalHeading title={t("teacherNotices.title")} />
      {groupLink && (
        <p className="flex flex-wrap items-center gap-3 rounded-md border p-3">
          <a className="underline" href={groupLink} target="_blank" rel="noopener noreferrer">
            {t("announcements.openGroup")}
          </a>
        </p>
      )}
      <section aria-labelledby="teacher-notifications" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="teacher-notifications" className="text-lg font-semibold">
            {t("notifications.title")}
          </h2>
          {panel.status === "ready" && items.length > 0 && (
            <Button variant="secondary" disabled={unread === 0} onClick={() => void markAll()}>
              <Check aria-hidden="true" />
              {t("notifications.markAll")}
            </Button>
          )}
        </div>
        {failed && <p role="alert" className="text-sm">{t("notifications.failed")}</p>}
        {notifications}
      </section>
      {withAnnouncements && (
        <section aria-labelledby="teacher-announcements" className="flex flex-col gap-3">
          <h2 id="teacher-announcements" className="text-lg font-semibold">
            {t("teacherNotices.announcements.title")}
          </h2>
          {notices}
        </section>
      )}
    </div>
  );
}
