import { useTranslation } from "react-i18next";
import { useSession } from "@/features/auth/SessionProvider";

/** Perfil do vínculo ativo da gestão, para o cartão de perfil do celular. */
export function useManagementProfile() {
  const { t } = useTranslation();
  const { state } = useSession();
  const session = state.status === "ready" ? state.session : undefined;
  const link = session?.links.find((l) => l.id === session.activeLinkId);
  return { line: link ? t(`layout.roles.${link.role}`) : "" };
}
