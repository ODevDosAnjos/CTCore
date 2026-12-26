import { api } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";

// Espelha StaffUser do OpenAPI (docs/openapi.yaml, RF-ACE-06).
export interface StaffUser {
  linkId: string;
  name: string;
  email: string;
  role: "ADMINISTRATOR" | "TEACHER";
  units: { id: string; name: string }[];
  lastAccessAt: string | null;
  status: "PENDING" | "ACTIVE" | "ENDED";
  canManage: boolean;
  /** RN-ASS-21: vagas que a pessoa ocupa (0 em convite pendente e no Coordenador nomeado). */
  seats: number;
}

export const inviteUser = (body: { email: string; name: string; unitIds: string[] }) => api<StaffUser>("/users", { method: "POST", body });
export const resendInvite = (linkId: string) => api<void>(`/users/${linkId}/resend`, { method: "POST" });
export const changeUnits = (linkId: string, unitIds: string[]) => api<StaffUser>(`/users/${linkId}/units`, { method: "PUT", body: { unitIds } });
export const deactivateUser = (linkId: string) => api<void>(`/users/${linkId}`, { method: "DELETE" });
export const appointMyself = (unitIds: string[]) => api<StaffUser>("/users/coordinator-appointment", { method: "POST", body: { unitIds } });
/** RN-ASS-21: valor mensal da vaga de Administrador, em centavos (só o Coordenador). */
export const fetchSeatPrice = () => api<{ adminSeatCents: number }>("/organization/admin-seat-price").then((r) => r.adminSeatCents);

// Lista de Pessoas › Administradores com o valor da vaga (D7: falha em qualquer um é erro de tela). O servidor decide quem acessa (403).
// `all`: a ficha também enxerga os desativados (ENDED), que a lista não mostra.
export function useUsers(all = false) {
  const users = useApiQuery<StaffUser[]>(all ? "/users?status=PENDING,ACTIVE,ENDED" : "/users");
  const price = useApiQuery<{ adminSeatCents: number }>("/organization/admin-seat-price");
  const parts = [users.status, price.status];
  const status = parts.includes("forbidden") ? "forbidden" : parts.some((s) => s === "error" || s === "notFound") ? "error" : parts.every((s) => s === "ready") ? "ready" : "loading";
  return {
    status,
    users: status === "ready" ? users.data : undefined,
    price: price.data?.adminSeatCents ?? 0,
    retry: () => {
      users.reload();
      price.reload();
    },
    // Recarrega a lista sem passar por "carregando" (depois de convidar, trocar unidades ou desativar).
    refresh: users.refresh,
  } as const;
}
