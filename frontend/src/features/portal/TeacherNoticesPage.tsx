import { useEffect, useState } from "react";
import { Check, ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { fetchAnnouncements } from "@/features/announcements/useAnnouncements";
import type { AnnouncementItem } from "@/features/announcements/types";
import { MoreNotifications, NotificationGroups } from "@/features/notifications/NotificationList";
import { useNotificationPanel } from "@/features/notifications/useNotifications";
import { ApiError } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PortalHeading } from "./PortalHeading";
import { refreshPortalShell } from "./usePortalShell";

type Loaded = { tick: number; rows?: AnnouncementItem[]; forbidden?: boolean };

// Comunicados que o Professor vê (RN-COM-01): os que enviou e os das turmas dele, já enviados e com o texto; só leitura, a primeira página, mais recentes primeiro.
function useTeacherAnnouncements() {
  const [tick, setTick] = useState(0);
  const [done, setDone] = useState<Loaded>();
  useEffect(() => {
    let alive = true;
    fetchAnnouncements({ q: "", pagina: 1, ordem: "", filtros: {}, tamanho: 25 }).then(
      (page) => alive && setDone({ tick, rows: page.rows }),
      (e) => alive && setDone({ tick, forbidden: e instanceof ApiError && e.status === 403 }),
    );
    return () => {
      alive = false;
    };
  }, [tick]);
  const current = done?.tick === tick ? done : undefined;
  const status = !current ? "loading" : current.rows ? "ready" : current.forbidden ? "forbidden" : "error";
  return { status, rows: current?.rows ?? [], retry: () => setTick((n) => n + 1) } as const;
}

// A linha abre o texto logo abaixo, fora do botão, para poder ser selecionado. Entra como texto, nunca como HTML.
function AnnouncementRow({ a }: { a: AnnouncementItem }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex min-h-11 w-full items-center gap-3 px-4 py-3 text-left hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span className="flex min-w-0 grow flex-col items-start gap-1.5">
          <Badge tone="neutral">{t(`announcements.types.${a.type}`)}</Badge>
          <span className="max-w-full break-words font-semibold">{a.title}</span>
          <span className="max-w-full break-words text-sm text-muted-foreground">
            {t(`announcements.targetList.${a.target.kind}`, { name: a.target.name })} · {formatDate(a.date)}
          </span>
        </span>
        <ChevronRight aria-hidden="true" className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} />
      </button>
      {open && <p className="whitespace-pre-wrap break-words px-4 pb-4">{a.body}</p>}
    </li>
  );
}

const BOX = "overflow-hidden rounded-card border bg-card";

// issue 789 (R4, RN-NOT-03, RN-COM-01): Avisos do Professor. Duas partes: as notificações do vínculo (como no sino, com "Marcar todas como lidas") e os comunicados, só leitura.
// O contador fica só na aba; ler uma notificação pede a releitura da moldura para ele baixar na hora. A leitura dos comunicados não depende de chave (issue 904).
export function TeacherNoticesPage() {
  const { t } = useTranslation();
  const panel = useNotificationPanel(true);
  const announcements = useTeacherAnnouncements();
  const [failed, setFailed] = useState(false);
  const items = panel.data?.items ?? [];
  const unread = panel.data?.unreadCount ?? 0;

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
        <MoreNotifications hasMore={panel.hasMore} loading={panel.loadingMore} onMore={panel.loadMore} />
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
      <section aria-labelledby="teacher-announcements" className="flex flex-col gap-3">
        <h2 id="teacher-announcements" className="text-lg font-semibold">
          {t("teacherNotices.announcements.title")}
        </h2>
        {notices}
      </section>
    </div>
  );
}
