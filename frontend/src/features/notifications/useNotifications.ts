import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";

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
  | "PAYMENT_DISPUTED";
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

type Loaded = { tick: number; data?: NotificationList; forbidden?: boolean };

// Painel: lista do vínculo ativo. Só consulta com o painel aberto.
export function useNotificationPanel(open: boolean, unitId?: string) {
  const [tick, setTick] = useState(0);
  const [done, setDone] = useState<Loaded>();

  useEffect(() => {
    if (!open) return;
    let alive = true;
    api<NotificationList>(withUnit("/notifications", unitId)).then(
      (data) => alive && setDone({ tick, data }),
      (e) => alive && setDone({ tick, forbidden: e instanceof ApiError && e.status === 403 }),
    );
    return () => {
      alive = false;
    };
  }, [open, tick, unitId]);

  const current = done?.tick === tick ? done : undefined;
  const status = !current ? "loading" : current.data ? "ready" : current.forbidden ? "forbidden" : "error";
  return {
    status,
    data: current?.data,
    retry: () => setTick((n) => n + 1),
    // RN-NOT-07: marca só esta como lida, na hora na tela; a navegação não espera e a falha se corrige no próximo refresh do contador.
    markRead: (id: string) => {
      const now = new Date().toISOString();
      setDone((d) =>
        d?.data
          ? { ...d, data: { items: d.data.items.map((n) => (n.id === id && n.readAt === null ? { ...n, readAt: now } : n)), unreadCount: Math.max(0, d.data.unreadCount - 1) } }
          : d,
      );
      return api(`/notifications/${id}/read`, { method: "POST" }).catch(() => undefined);
    },
    // Erros sobem (ApiError) para a tela.
    readAll: async () => {
      await api<{ changed: number }>("/notifications/read-all", { method: "POST" });
      const now = new Date().toISOString();
      setDone((d) => (d?.data ? { ...d, data: { items: d.data.items.map((n) => ({ ...n, readAt: n.readAt ?? now })), unreadCount: 0 } } : d));
    },
  } as const;
}
