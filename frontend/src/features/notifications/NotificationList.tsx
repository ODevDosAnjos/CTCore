import { formatPhone } from "@/components/fields/masks";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { TONE_CLASS } from "@/components/ui/status-tone";
import { cn } from "@/lib/utils";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { NOTIFICATION_LOOK, notificationTarget, relativeTime } from "./notificationActions";
import type { AppNotification } from "./useNotifications";

function Row({ n, onOpen, showUnit }: { n: AppNotification; onOpen: (n: AppNotification) => void; showUnit: boolean }) {
  const { t } = useTranslation();
  const unread = n.readAt === null;
  const rel = relativeTime(n.createdAt);
  const p = n.params;
  const { icon: Icon, tone } = NOTIFICATION_LOOK[n.type];
  const text = t(`notifications.types.${n.type}.text`, {
    studentName: String(p.studentName ?? ""),
    personName: String(p.personName ?? ""),
    name: String(p.name ?? ""),
    className: String(p.className ?? ""),
    teacherName: String(p.teacherName ?? ""),
    phone: formatPhone(String(p.phone ?? "")),
    unitName: String(p.unitName ?? n.unitName ?? ""),
    amount: typeof p.amountCents === "number" ? formatCurrency(p.amountCents) : "",
  });
  return (
    <li className="border-t first:border-t-0">
      <Link
        to={notificationTarget(n)}
        onClick={() => onOpen(n)}
        className={cn("flex min-h-11 gap-3 px-4 py-3 hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring", unread && "bg-surface-soft")}
      >
        <span aria-hidden="true" className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", TONE_CLASS[tone])}>
          <Icon className="size-4" />
        </span>
        <span className="flex min-w-0 grow flex-col gap-0.5">
          <span className={cn("text-sm", unread ? "font-semibold" : "font-normal")}>{t(`notifications.types.${n.type}.title`)}</span>
          <span className="break-words text-[13px] text-muted-foreground">{text}</span>
          <time className="text-xs text-muted-foreground" dateTime={n.createdAt} title={formatDateTime(n.createdAt)}>
            {t(`notifications.time.${rel.key}`, { count: rel.count })}
          </time>
          {showUnit && n.unitName && (
            <span className="text-xs text-muted-foreground">
              <span className="sr-only">{t("notifications.unitLabel")}: </span>
              {n.unitName}
            </span>
          )}
        </span>
        {unread && (
          <>
            <span aria-hidden="true" className="mt-1 size-2 shrink-0 rounded-full bg-brand" />
            <span className="sr-only">{t("notifications.unreadDot")}</span>
          </>
        )}
      </Link>
    </li>
  );
}

/** Próximas 25 (issue 112); some quando não há mais. */
export function MoreNotifications({ hasMore, loading, onMore }: { hasMore: boolean; loading: boolean; onMore: () => void }) {
  const { t } = useTranslation();
  if (!hasMore) return null;
  return (
    <div className="flex justify-center border-t px-4 py-2">
      <Button type="button" variant="ghost" size="sm" disabled={loading} onClick={onMore}>
        {t("notifications.more")}
      </Button>
    </div>
  );
}

/** Notificações agrupadas por Hoje, Esta semana e Mais antigas (RN-NOT-06); a mesma lista do sino da gestão e dos Avisos do Professor (issue 789). */
export function NotificationGroups({ items, onOpen, showUnit }: { items: AppNotification[]; onOpen: (n: AppNotification) => void; showUnit: boolean }) {
  const { t } = useTranslation();
  return (
    <>
      {(["TODAY", "WEEK", "OLDER"] as const).map((group) => {
        const rows = items.filter((n) => n.group === group);
        if (rows.length === 0) return null;
        return (
          <section key={group} aria-labelledby={`notif-${group}`}>
            <h3 id={`notif-${group}`} className="bg-surface-soft px-4 py-1.5 text-xs font-semibold uppercase text-muted-foreground">
              {t(`notifications.groups.${group}`)}
            </h3>
            <ul>
              {rows.map((n) => (
                <Row key={n.id} n={n} onOpen={onOpen} showUnit={showUnit} />
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
