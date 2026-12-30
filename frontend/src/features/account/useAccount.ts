import { useRef } from "react";
import { api } from "@/lib/api";
import { useScopedQuery } from "@/lib/useApiQuery";
import { useSession, type SessionView } from "@/features/auth/SessionProvider";

// Espelha AccountSession do OpenAPI (docs/openapi.yaml).
export interface AccountSessionItem {
  id: string;
  device: string;
  city: string | null;
  createdAt: string;
  lastUsedAt: string;
  current: boolean;
}

/** Relê a sessão (e-mail, duas etapas) sem passar por "carregando", para a tela não desmontar. */
export function useReloadSession() {
  const { setSession } = useSession();
  return async () => setSession(await api<SessionView>("/auth/session"));
}

/** Foto da conta para o avatar. A URL assinada vence: se a imagem falhar, a sessão é relida uma vez por montagem, sem laço. */
export function useAccountPhoto() {
  const { state } = useSession();
  const reload = useReloadSession();
  const retried = useRef(false);
  return {
    photoUrl: state.status === "ready" ? state.session.account.photoUrl : undefined,
    onPhotoError: () => {
      if (retried.current) return;
      retried.current = true;
      reload().catch(() => {}); // sem releitura ficam as iniciais
    },
  };
}

// Espelha AccountActivity do OpenAPI (RN-ACE-25); `ip` já vem mascarado.
export type AccountActivityResult = "SIGNED_IN" | "WRONG_PASSWORD" | "WRONG_CODE" | "WRONG_EMAIL_CODE" | "LOCKED" | "SESSION_REPLACED";
export interface AccountActivityItem {
  at: string;
  result: AccountActivityResult;
  device: string;
  city: string | null;
  ip: string | null;
}

// Espelha TrustedComputer do OpenAPI (RN-ACE-31): sem código nem hash.
export interface TrustedComputerItem {
  id: string;
  device: string;
  createdAt: string;
  expiresAt: string;
  lastUsedAt: string | null;
  current: boolean;
}

export const useTrustedComputers = () => useAccountList<TrustedComputerItem>("/auth/trusted-computers");
export const useAccountSessions = () => useAccountList<AccountSessionItem>("/auth/sessions");
export const useAccountActivity = () => useAccountList<AccountActivityItem>("/auth/activity");

function useAccountList<T>(path: string) {
  const q = useScopedQuery<T[]>(["account", path], () => api<T[]>(path));
  const { refetch } = q;
  return {
    status: q.data ? ("ready" as const) : q.isError ? ("error" as const) : ("loading" as const),
    items: q.data ?? [],
    reload: () => void refetch(),
  };
}
