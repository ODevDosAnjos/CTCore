import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";

// Espelham Notification, NotificationList e NotificationPreferences do OpenAPI (docs/openapi.yaml).
export type NotificationType =
  | "PAYMENT_RECEIVED"
  | "STUDENT_MAJORITY"
  | "EMAIL_PROBLEM"
  | "INVITE_PENDING"
  | "CLOSURE_REQUEST"
  | "MP_DISCONNECTED"
  | "SUBSCRIPTION_OVERDUE"
  | "PORTAL_REQUEST"
  | "PAYMENT_PROOF"
  | "PAYMENT_REFUSED"
  | "PAYMENT_DISPUTED"
  | "PAYMENT_DUPLICATE"
  | "PAYMENT_UNMATCHED"
  | "DATA_DELETION_REQUEST"
  | "SUBSCRIPTION_INVOICE_DUE"
  | "SUBSCRIPTION_STATUS_CHANGE"
  | "SUBSCRIPTION_COURTESY_ENDING"
  | "SUBSCRIPTION_PRICE_CHANGE"
  | "SUBSCRIPTION_PRICE_CANCELED"
  | "PLATFORM_NOTICE"
  | "MODALITY_REACTIVATED"
  | "TRIAL_REQUEST"
  | "CLASS_WITHOUT_TEACHER";
export interface AppNotification {
  id: string;
  type: NotificationType;
  group: "TODAY" | "WEEK" | "OLDER";
  createdAt: string;
  readAt: string | null;
  refType: string | null;
  refId: string | null;
  params: Record<string, unknown>;
  unitId: string | null;
  unitName: string | null;
}
export interface NotificationList {
  items: AppNotification[];
  unreadCount: number;
}
export interface NotificationPreferences {
  receiveAll: boolean;
  canReceiveAll: boolean;
}

/** D6: o contador é consultado a cada 60 s. */
export const POLL_MS = 60_000;

// RN-NOT-08: a unidade escolhida no topo vai na consulta; sem ela ("Todas as unidades"), todas as do vínculo.
const withUnit = (path: string, unitId?: string) => (unitId ? `${path}?${new URLSearchParams({ unitId })}` : path);

// Contador do sino. 403 (perfil sem sino) esconde o sino; qualquer outra falha só deixa o contador como estava.
export function useUnreadCount(unitId?: string) {
  const [count, setCount] = useState(0);
  const [forbidden, setForbidden] = useState(false);
  const refresh = useCallback(() => {
    api<{ count: number }>(withUnit("/notifications/unread-count", unitId)).then(
      (v) => setCount(v.count),
      (e) => e instanceof ApiError && e.status === 403 && setForbidden(true),
    );
  }, [unitId]);
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, POLL_MS);
    return () => clearInterval(timer);
  }, [refresh]);
  return { count, forbidden, refresh, setCount } as const;
}

// Lista do painel (RF-COM-04). Só consulta com o painel aberto; o servidor decide o alcance (403).
export function useNotificationPanel(open: boolean, unitId?: string) {
  const q = useApiQuery<NotificationList>(open ? withUnit("/notifications", unitId) : null);
  const status = q.status === "ready" ? "ready" : q.status === "forbidden" ? "forbidden" : q.status === "loading" || q.status === "idle" ? "loading" : "error";

  return {
    status,
    data: q.data,
    retry: q.reload,
    // Marca na hora e avisa o servidor; falha na rede não desfaz.
    markRead: (id: string) => {
      const now = new Date().toISOString();
      q.setData((d) => (d ? { items: d.items.map((n) => (n.id === id && n.readAt === null ? { ...n, readAt: now } : n)), unreadCount: Math.max(0, d.unreadCount - 1) } : d));
      return api(`/notifications/${id}/read`, { method: "POST" }).catch(() => undefined);
    },
    // Erro sobe para a tela mostrar.
    readAll: async () => {
      await api<{ changed: number }>("/notifications/read-all", { method: "POST" });
      const now = new Date().toISOString();
      q.setData((d) => (d ? { items: d.items.map((n) => ({ ...n, readAt: n.readAt ?? now })), unreadCount: 0 } : d));
    },
  } as const;
}
