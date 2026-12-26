import { useEffect, useRef } from "react";
import { useReloadSession } from "@/features/account/useAccount";
import { useSession } from "@/features/auth/SessionProvider";
import { api } from "@/lib/api";
import { hasUnseen, latestDate, type NewsContent } from "./content";

/** RF-AJU-04: ao abrir Novidades, grava no servidor até onde a conta viu e relê a sessão (o ponto do avatar some). Falha não avisa: o ponto fica. */
export function useNewsSeen(content: NewsContent | null) {
  const { state } = useSession();
  const reload = useReloadSession();
  const sending = useRef(false);
  const seen = state.status === "ready" ? state.session.account.newsSeenUntil : undefined;
  const ready = state.status === "ready";
  useEffect(() => {
    const until = content && latestDate(content);
    if (!ready || !content || !until || !hasUnseen(content, seen) || sending.current) return;
    sending.current = true;
    api("/auth/news-seen", { method: "PUT", body: { until } })
      .then(reload)
      .catch(() => {})
      .finally(() => {
        sending.current = false;
      });
  }, [ready, content, seen]); // eslint-disable-line react-hooks/exhaustive-deps -- `reload` muda a cada render
}
