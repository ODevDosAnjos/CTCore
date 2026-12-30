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
}

export const inviteUser = (body: { email: string; name: string; unitIds: string[] }) => api<StaffUser>("/users", { method: "POST", body });
export const resendInvite = (linkId: string) => api<void>(`/users/${linkId}/resend`, { method: "POST" });
export const changeUnits = (linkId: string, unitIds: string[]) => api<StaffUser>(`/users/${linkId}/units`, { method: "PUT", body: { unitIds } });
export const deactivateUser = (linkId: string) => api<void>(`/users/${linkId}`, { method: "DELETE" });
export const appointMyself = (unitIds: string[]) => api<StaffUser>("/users/coordinator-appointment", { method: "POST", body: { unitIds } });
// Lista de Pessoas › Administradores. O servidor decide quem acessa (403).
// `all`: a ficha também enxerga os desativados (ENDED), que a lista não mostra.
export function useUsers(all = false) {
  const users = useApiQuery<StaffUser[]>(all ? "/users?status=PENDING,ACTIVE,ENDED" : "/users");
  const status = users.status === "forbidden" ? "forbidden" : users.status === "error" || users.status === "notFound" ? "error" : users.status === "ready" ? "ready" : "loading";
  return {
    status,
    users: status === "ready" ? users.data : undefined,
    retry: users.reload,
    // Recarrega a lista sem passar por "carregando" (depois de convidar, trocar unidades ou desativar).
    refresh: users.refresh,
  } as const;
}
