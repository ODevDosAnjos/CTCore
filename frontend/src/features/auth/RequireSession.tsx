import { useCallback, useEffect, useState } from "react";
import { Navigate, Outlet, useLocation, useNavigate } from "react-router";
import { ErrorState, LoadingState } from "@/components/states";
import { api, ApiError, peekSession, setSessionExpiredHandler } from "@/lib/api";
import { ChooseLinkPage } from "./ChooseLinkPage";
import { SessionExpired } from "./SessionExpired";
import { useSession, type SessionView } from "./SessionProvider";

/**
 * Issue 1192: recebe a sessão que voltou, pelo login por cima ou por outra aba. A mesma conta no mesmo vínculo continua na tela;
 * outra conta ou outro vínculo a descarta e começa no Início, para nada ser visto nem gravado no nome errado.
 */
function useAdoptSession() {
  const { now, setSession } = useSession();
  const navigate = useNavigate();
  const [discarded, setDiscarded] = useState(0);
  const adopt = useCallback(
    async (session: SessionView) => {
      const before = now();
      if (before.status !== "ready") return;
      const was = before.session;
      let next = session;
      const sameAccount = next.account.id === was.account.id;
      // Vários vínculos: a sessão nova nasce sem nenhum; volta ao de antes, sem perguntar.
      if (before.expired && sameAccount && was.activeLinkId && !next.activeLinkId && next.links.some((l) => l.id === was.activeLinkId)) {
        try {
          next = await api<SessionView>("/auth/session/link", { method: "PUT", body: { linkId: was.activeLinkId } });
        } catch (e) {
          if (!(e instanceof ApiError && e.status === 404)) throw e; // 404: o vínculo acabou, vale a escolha
        }
      }
      if (now() !== before) return; // no meio do caminho a pessoa saiu ou outra aba já trouxe a sessão
      const moved = !sameAccount || (!!was.activeLinkId && was.activeLinkId !== next.activeLinkId);
      // RN-PNL-03: a liberação do suporte dada, encerrada ou vencida aparece na volta à aba.
      if (!moved && !before.expired && JSON.stringify(was.support) === JSON.stringify(next.support)) return;
      if (moved) {
        // O roteador troca de tela numa transição, depois da sessão: sem isto o formulário antigo ainda aceitaria um Salvar no vínculo novo.
        setDiscarded((n) => n + 1);
        navigate("/", { replace: true });
      }
      setSession(next);
    },
    [now, setSession, navigate],
  );
  return { adopt, discarded };
}

export function RequireSession() {
  const { state, now, expire, refresh } = useSession();
  const { pathname, search } = useLocation();
  const { adopt, discarded } = useAdoptSession();
  useEffect(() => {
    setSessionExpiredHandler(expire);
    return () => setSessionExpiredHandler(undefined);
  }, [expire]);
  // A tela pode ter ficado parada, e outra aba pode ter trocado a sessão: confere quando a pessoa volta.
  useEffect(() => {
    let busy = false;
    const check = async () => {
      const before = now();
      if (busy || before.status !== "ready" || document.visibilityState === "hidden") return;
      busy = true;
      try {
        const session = await peekSession<SessionView>();
        if (session && now() === before) await adopt(session);
      } catch {
        // fica como está; a próxima ação ou a próxima volta confere de novo
      } finally {
        busy = false;
      }
    };
    const onReturn = () => void check();
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [now, adopt]);
  if (state.status === "loading") return <LoadingState />;
  if (state.status === "error") return <ErrorState onRetry={() => void refresh()} />;
  // saiu de propósito (useLogout): /entrar limpo, sem `next` (D2)
  // RN-ACE-23: outro aparelho entrou na gestão: /entrar limpo, com o aviso
  if (state.status === "anon" && (state.out || state.replaced)) return <Navigate to="/entrar" replace />;
  if (state.status === "anon") return <Navigate to={`/entrar?${new URLSearchParams({ next: pathname + search })}`} replace />;
  if (state.status !== "ready") return null;
  const { account, links, activeLinkId } = state.session;
  return (
    <>
      {/* RN-ACE-03: vários vínculos e nenhum ativo → a página de escolha no lugar do app; só sai com a escolha ou com Sair. */}
      {links.length > 1 && !activeLinkId ? <ChooseLinkPage /> : <Outlet key={`${account.id}:${discarded}`} />}
      {state.expired && <SessionExpired email={account.email} onSession={adopt} />}
    </>
  );
}
