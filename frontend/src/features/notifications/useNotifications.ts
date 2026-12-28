import { useCallback, useEffect, useState } from "react";
import { keepPreviousData, useInfiniteQuery, type InfiniteData } from "@tanstack/react-query";
import { api, ApiError } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import { useQueryScope } from "@/lib/useApiQuery";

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
  page: number;
  size: number;
  total: number;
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

// Lista do painel (RF-COM-04). Só consulta com o painel aberto; o servidor decide o alcance (403). Vem de 25 em 25, com "Ver mais" (issue 112).
export function useNotificationPanel(open: boolean, unitId?: string, filter: "all" | "unread" = "all") {
  const scope = useQueryScope();
  const key = [...scope, "notifications", unitId ?? "", filter];
  const q = useInfiniteQuery(
    {
      queryKey: key,
      queryFn: ({ pageParam }) => {
        const p = new URLSearchParams({ page: String(pageParam), size: "25" });
        if (unitId) p.set("unitId", unitId);
        if (filter === "unread") p.set("filter", filter);
        return api<NotificationList>(`/notifications?${p}`);
      },
      initialPageParam: 1,
      getNextPageParam: (last) => (last.page * last.size < last.total ? last.page + 1 : undefined),
      enabled: open && scope[1] !== null,
      placeholderData: keepPreviousData,
    },
    queryClient,
  );
  const status = q.data ? "ready" : q.isError ? (q.error instanceof ApiError && q.error.status === 403 ? "forbidden" : "error") : "loading";
  const pages = q.data?.pages ?? [];
  // Aviso novo entre uma página e outra empurra a lista: o repetido sai.
  const items = [...new Map(pages.flatMap((p) => p.items).map((n) => [n.id, n])).values()];
  const data = q.data ? { items, unreadCount: pages[0].unreadCount, total: pages[0].total } : undefined;

  // Ajusta as páginas já acumuladas, sem esperar a busca nova.
  const change = (fn: (n: AppNotification) => AppNotification, unread: (count: number) => number) =>
    queryClient.setQueriesData<InfiniteData<NotificationList>>({ queryKey: [...scope, "notifications", unitId ?? ""] }, (d) =>
      d ? { ...d, pages: d.pages.map((p) => ({ ...p, items: p.items.map(fn), unreadCount: unread(p.unreadCount) })) } : d,
    );

  return {
    status,
    data,
    retry: () => void q.refetch(),
    hasMore: q.hasNextPage,
    loadingMore: q.isFetchingNextPage,
    loadMore: () => void q.fetchNextPage(),
    // Marca na hora e avisa o servidor; falha na rede não desfaz.
    markRead: (id: string) => {
      const now = new Date().toISOString();
      change((n) => (n.id === id && n.readAt === null ? { ...n, readAt: now } : n), (c) => Math.max(0, c - 1));
      return api(`/notifications/${id}/read`, { method: "POST" }).catch(() => undefined);
    },
    // Erro sobe para a tela mostrar.
    readAll: async () => {
      await api<{ changed: number }>("/notifications/read-all", { method: "POST" });
      const now = new Date().toISOString();
      change((n) => ({ ...n, readAt: n.readAt ?? now }), () => 0);
    },
  } as const;
}
