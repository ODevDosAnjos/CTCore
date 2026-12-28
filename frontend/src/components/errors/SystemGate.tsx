import { Component, useState, useSyncExternalStore, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { useSession } from "@/features/auth/SessionProvider";
import { SupportTicketDialog, useTicketSender } from "@/features/support/SupportTicketDialog";
import { getConnection, reportClientError, setConnection, subscribeConnection } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import { findRoute, routeById } from "@/routes";
import { SystemScreen } from "./SystemScreen";

/** RNF-61 e RF-AJU-05: a tela quebrada da equipe abre o chamado com o código; a janela fica fora da fronteira de erro. */
function CrashScreen({ traceId, onRetry, onHome }: { traceId?: string; onRetry: () => void; onHome: () => void }) {
  const [asking, setAsking] = useState(false);
  const canAsk = !!useTicketSender();
  return (
    <>
      <SystemScreen problem="crash" traceId={traceId} onRetry={onRetry} onHome={onHome} onSupport={canAsk ? () => setAsking(true) : undefined} />
      {asking && <SupportTicketDialog traceId={traceId} onClose={() => setAsking(false)} />}
    </>
  );
}

/** Fronteira de erro (só existe como classe). Volta a tentar desenhar quando `resetKey` muda. */
class Boundary extends Component<{ resetKey: string; onCatch: (error: unknown) => void; fallback: (reset: () => void) => ReactNode; children: ReactNode }, { failed: boolean; key: string }> {
  state = { failed: false, key: this.props.resetKey };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  static getDerivedStateFromProps(props: { resetKey: string }, state: { failed: boolean; key: string }) {
    return props.resetKey === state.key ? null : { failed: false, key: props.resetKey };
  }
  componentDidCatch(error: unknown) {
    this.props.onCatch(error);
  }
  render() {
    return this.state.failed ? this.props.fallback(() => this.setState({ failed: false })) : this.props.children;
  }
}

/** RNF-61, nível 5: tela que quebra, servidor fora e falta de internet. Envolve as rotas, dentro do roteador e da sessão. */
export function SystemGate({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { state, refresh } = useSession();
  const connection = useSyncExternalStore(subscribeConnection, getConnection);
  const [traceId, setTraceId] = useState<string>();
  const route = findRoute(pathname);
  // A carteirinha tem a cópia guardada e a faixa "Sem conexão" dela (RN-POR-11).
  const problem = connection === "ok" || route?.id === "portalCard" ? undefined : connection;
  const home = () => navigate(routeById("home").path);

  const report = (error: unknown) => {
    setTraceId(undefined);
    if (state.status !== "ready") return; // sem sessão não há registro, e a tela fica sem código
    const name = (error instanceof Error ? error.name : "").replace(/[^A-Za-z]/g, "").slice(0, 40) || "Error";
    void reportClientError(route?.path ?? "/", name).then(setTraceId);
  };

  const reconnect = () => {
    setConnection("ok");
    void queryClient.refetchQueries({ predicate: (q) => q.state.status === "error" });
    if (state.status === "error") void refresh();
  };

  return (
    <>
      {problem && <SystemScreen problem={problem} onRetry={reconnect} onHome={() => (home(), reconnect())} />}
      {/* Escondidas, e não desmontadas, para não perder o que foi digitado. */}
      <div className={problem ? "hidden" : "contents"}>
        <Boundary
          resetKey={pathname}
          onCatch={report}
          fallback={(reset) => {
            const retry = () => {
              queryClient.removeQueries(); // dado que quebrou a tela é buscado de novo
              reset();
            };
            // Ir a outro endereço já zera a fronteira (resetKey); zerar antes redesenharia a tela que quebrou.
            const goHome = () => (pathname === routeById("home").path ? retry() : (queryClient.removeQueries(), home()));
            return <CrashScreen traceId={traceId} onRetry={retry} onHome={goHome} />;
          }}
        >
          {children}
        </Boundary>
      </div>
    </>
  );
}
