import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeft } from "lucide-react";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { useBelowSm } from "@/components/query/useBelowSm";
import { cn } from "@/lib/utils";
import { MoreNotifications, NotificationGroups } from "./NotificationList";
import { useNotificationPanel, type AppNotification } from "./useNotifications";

type Filter = "all" | "unread";

// RF-NOT-01: painel do sino. A barreira de permissão é do servidor (403 vira o estado sem permissão).
// Montado só com o popover aberto: abrir busca de novo.
export function NotificationPanel({
  onClose,
  onBack,
  onUnread,
  unitId,
  showUnit,
}: {
  onClose: () => void;
  onBack: () => void;
  onUnread: (count: number) => void;
  unitId?: string;
  showUnit: boolean;
}) {
  const { t } = useTranslation();
  const phone = useBelowSm();
  const [filter, setFilter] = useState<Filter>("all");
  const panel = useNotificationPanel(true, unitId, filter);
  const [failed, setFailed] = useState(false);
  const unreadCount = panel.data?.unreadCount;
  useEffect(() => {
    if (unreadCount !== undefined) onUnread(unreadCount);
  }, [unreadCount, onUnread]);

  const items = panel.data?.items ?? [];
  const unread = unreadCount ?? 0;
  const shown = filter === "unread" ? items.filter((n) => n.readAt === null) : items;
  const more = <MoreNotifications hasMore={panel.hasMore} loading={panel.loadingMore} onMore={panel.loadMore} />;

  const markAll = () => panel.readAll().then(() => setFailed(false), () => setFailed(true));

  const open = (n: AppNotification) => {
    if (n.readAt === null) {
      panel.markRead(n.id);
      // O painel fecha já: o sino baixa na hora, sem esperar o efeito nem os 60 s.
      if (unreadCount !== undefined) onUnread(Math.max(0, unreadCount - 1));
    }
    onClose();
  };

  let body;
  if (panel.status === "loading") body = <LoadingState />;
  else if (panel.status === "forbidden") body = <ForbiddenState />;
  else if (panel.status === "error") body = <ErrorState onRetry={panel.retry} />;
  else if (items.length === 0 && filter === "all") body = <EmptyState title={t("notifications.empty.title")} text={t("notifications.empty.text")} />;
  else if (shown.length === 0 && unread === 0) body = <EmptyState title={t("notifications.allRead.title")} text={t("notifications.allRead.text")} />;
  else {
    body = (
      <div className="flex flex-col">
        {unread === 0 && (
          <p role="status" className="px-4 pb-2 text-sm font-medium">
            {t("notifications.allRead.title")}
          </p>
        )}
        <NotificationGroups items={shown} onOpen={open} showUnit={showUnit} />
        {more}
      </div>
    );
  }

  const ready = panel.status === "ready" && (items.length > 0 || filter === "unread");
  const pill = (active: boolean) =>
    cn(
      "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium after:absolute after:left-0 after:top-1/2 after:h-11 after:w-full after:-translate-y-1/2 relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
      active ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card hover:bg-surface-soft",
    );
  const markAllButton = (
    <Button writes variant="ghost" size="sm" disabled={unread === 0} onClick={markAll}>
      {phone ? t("notifications.markAllShort") : t("notifications.markAll")}
    </Button>
  );

  return (
    <div className="flex flex-col gap-3 pb-4">
      <div className="flex items-center justify-between gap-3 px-4 pt-4">
        <div className="flex min-w-0 items-center gap-2">
          {phone && (
            <div className="-ml-2 flex">
              <Button variant="ghost" size="icon" className="min-h-11 min-w-11" aria-label={t("notifications.back")} onClick={onBack}>
                <ArrowLeft aria-hidden="true" />
              </Button>
            </div>
          )}
          <h2 className="font-heading text-xl font-semibold sm:uppercase">{t("notifications.title")}</h2>
        </div>
        {ready && !phone && markAllButton}
      </div>
      {ready && (
        <div className="flex items-center justify-between gap-2 px-4">
          <div role="group" aria-label={t("notifications.filters.label")} className="flex gap-2">
            <button type="button" className={pill(filter === "all")} aria-pressed={filter === "all"} onClick={() => setFilter("all")}>
              {t("notifications.filters.all")}
            </button>
            <button type="button" className={pill(filter === "unread")} aria-pressed={filter === "unread"} onClick={() => setFilter("unread")}>
              {t("notifications.filters.unread")}
              {unread > 0 && <span className="text-xs opacity-75">{unread}</span>}
            </button>
          </div>
          {phone && markAllButton}
        </div>
      )}
      {failed && (
        <p role="alert" className="px-4 text-sm">
          {t("notifications.failed")}
        </p>
      )}
      {panel.status === "ready" ? body : <div className="px-4">{body}</div>}
      {panel.status === "ready" && <p className="px-4 text-center text-xs text-muted-foreground">{t("notifications.retention")}</p>}
    </div>
  );
}
