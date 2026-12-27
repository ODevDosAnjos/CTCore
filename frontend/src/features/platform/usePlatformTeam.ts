import { useTranslation } from "react-i18next";
import { useApiQuery } from "@/lib/useApiQuery";
import { writePlatform } from "./platformWrite";

// Espelha PlatformStaffMember e PlatformStaffInput do OpenAPI (RF-PNL-11).
export interface TeamMember {
  accountId: string;
  name: string;
  email: string;
  role: "OWNER" | "SUPPORT";
  twoFactor: boolean;
  lastAccessAt: string | null;
}
export type TeamInput = Pick<TeamMember, "name" | "email" | "role">;

export function usePlatformTeam() {
  const q = useApiQuery<TeamMember[]>("/platform/staff");
  return { ...q, status: q.status === "idle" ? ("loading" as const) : q.status };
}

/** Convida e desativa; o erro (WriteError) traz o texto da janela e o de cada campo. Quem chama recarrega a lista. */
export function usePlatformTeamActions() {
  const { t } = useTranslation();
  return {
    invite: (body: TeamInput) => writePlatform(t, "staff", "/platform/staff", "POST", body),
    deactivate: (id: string) => writePlatform(t, "staff", `/platform/staff/${id}/deactivation`, "POST"),
  };
}
