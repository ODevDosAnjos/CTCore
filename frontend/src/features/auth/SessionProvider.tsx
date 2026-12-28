import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, ApiError, endExpired, setSessionReplacedHandler } from "@/lib/api";
import { clearQueries } from "@/lib/queryClient";
import { forgetTerms } from "@/components/query/searchTerms";

export interface SessionView {
  account: { id: string; email: string; name?: string | null; passwordChangedAt?: string | null; phone?: string | null; photoUrl?: string | null; newsSeenUntil?: string | null };
  links: { id: string; organizationId: string; organizationName: string; role: string; unitIds: string[]; unitNames?: string[]; startsOn?: string | null; studentNames?: string[]; lastAccessAt?: string | null }[];
  activeLinkId?: string | null;
  twoFactor: { enabled: boolean; required: boolean; enabledAt?: string | null; backupCodesRemaining?: number };
  /** Só a equipe da plataforma (RF-PNL-01): a sessão dela não tem vínculo. */
  platform?: { role: "OWNER" | "SUPPORT" } | null;
  /** Só em modo suporte (RN-PNL-02): `links` traz então um vínculo que representa a organização. */
  support?: { organizationId: string; organizationName: string; canWrite: boolean; until?: string | null } | null;
}

type State = { status: "loading" | "anon" | "error"; out?: boolean; replaced?: boolean; transferred?: boolean } | { status: "ready"; session: SessionView; /** Venceu com a tela aberta: o login está por cima dela (issue 1192). */ expired?: true };
interface Ctx {
  state: State;
  /** O estado deste instante, para quem responde fora do desenho da tela. */
  now: () => State;
  /** A sessão venceu: mantém a tela e pede o login por cima. Falso quando não há sessão na tela. */
  expire: () => boolean;
  refresh: () => Promise<void>;
  setSession: (s: SessionView) => void;
  clear: (transferred?: boolean) => void;
}

const SessionCtx = createContext<Ctx | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setStateRaw] = useState<State>({ status: "loading" });
  // O cache de consultas vale para um vínculo só: troca de vínculo, saída e sessão substituída o esvaziam (R6).
  // Esvazia antes de a árvore nova renderizar; a primeira entrada (cache já vazio) e o "carregando" do refresh não esvaziam.
  const linkRef = useRef<string | null>(null);
  // A leitura da sessão pode responder (ou desistir, depois das novas tentativas) com o provedor já desmontado.
  const stateRef = useRef<State>({ status: "loading" });
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => void (mountedRef.current = false);
  }, []);
  const setState = useCallback((next: State) => {
    if (!mountedRef.current) return;
    stateRef.current = next;
    if (next.status !== "loading" && !(next.status === "ready" && next.expired)) {
      // Com a conta na chave: duas contas do painel, as duas sem vínculo, não dividem o cache.
      const link = next.status === "ready" ? `${next.session.account.id}:${next.session.activeLinkId ?? ""}` : null;
      endExpired(link !== null && link === linkRef.current);
      if (link !== linkRef.current && linkRef.current !== null) {
        clearQueries();
        forgetTerms();
      }
      linkRef.current = link;
    }
    setStateRaw(next);
  }, []);
  const refresh = useCallback(async () => {
    // Com o login por cima, reler esperaria por ele e desmontaria a tela; a sessão nova chega pela entrada.
    if (stateRef.current.status === "ready" && stateRef.current.expired) return;
    setState({ status: "loading" });
    try {
      setState({ status: "ready", session: await api<SessionView>("/auth/session") });
    } catch (e) {
      setState(e instanceof ApiError && e.status === 401 ? { status: "anon", replaced: e.code === "SESSION_REPLACED" } : { status: "error" });
    }
  }, [setState]);
  const now = useCallback(() => stateRef.current, []);
  const expire = useCallback(() => {
    const state = stateRef.current;
    if (state.status !== "ready") return false;
    setState({ ...state, expired: true });
    return true;
  }, [setState]);
  useEffect(() => {
    setSessionReplacedHandler(() => setState({ status: "anon", replaced: true }));
    return () => setSessionReplacedHandler(undefined);
  }, [setState]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const value = useMemo(() => ({ state, now, expire, refresh, setSession: (session: SessionView) => setState({ status: "ready", session }), clear: (transferred?: boolean) => setState({ status: "anon", out: true, transferred: transferred === true }) }), [state, now, expire, refresh, setState]);
  return <SessionCtx.Provider value={value}>{children}</SessionCtx.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionCtx);
  if (!ctx) throw new Error("useSession fora do SessionProvider");
  return ctx;
}

/** A sessão, ou nada fora do provedor (peça que também aparece sem ela, como o aviso de erro). */
export const useOptionalSession = () => useContext(SessionCtx);

/** Vínculo ativo para a chave do cache; vazio sem sessão ou fora do provedor. */
export function useActiveLinkId() {
  const ctx = useContext(SessionCtx);
  return ctx?.state.status === "ready" ? (ctx.state.session.activeLinkId ?? "") : "";
}
