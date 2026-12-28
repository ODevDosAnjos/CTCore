import { Outlet } from "react-router";
import { PlatformShell } from "@/features/platform/PlatformShell";
import { ManagementShell } from "@/features/permissions/ManagementShell";
import { PortalShell } from "@/features/portal/PortalShell";
import { RequirePortalTerm } from "@/features/portal/RequirePortalTerm";
import { TeacherProviders } from "@/features/portal/TeacherProviders";
import { usesManagementShell } from "@/routes";
import { RequirePlatformTerms } from "./RequirePlatformTerms";
import { useSession } from "./SessionProvider";

// RNF-43: a moldura é escolhida pelo perfil do vínculo ativo e montada uma vez; `key` do vínculo a refaz ao trocar de organização ou de perfil (R8).
// Coordenador e Administrador: gestão. Professor (issue 789): moldura do portal, com as permissões dele, sem o termo. Aluno e Responsável: portal; o termo pendente leva ao aceite antes da moldura (RN-POR-03).
export function RoleShell() {
  const { state } = useSession();
  const session = state.status === "ready" ? state.session : undefined;
  const link = session?.links.find((l) => l.id === session.activeLinkId);
  // RF-PNL-01: a equipe da plataforma não tem vínculo; a moldura dela vem da sessão (platform).
  if (!link && session?.platform) return <PlatformShell />;
  if (!link) return <Outlet />;
  // RF-PNL-07: versão nova dos Termos ou do contrato pede novo aceite do Coordenador.
  // Em modo suporte (RN-PNL-02) o aceite é do Coordenador, não da equipe.
  if (link.role === "COORDINATOR" && !session?.support)
    return (
      <RequirePlatformTerms key={link.id}>
        <ManagementShell />
      </RequirePlatformTerms>
    );
  if (usesManagementShell(link.role)) return <ManagementShell key={link.id} />;
  if (link.role === "TEACHER")
    return (
      <TeacherProviders key={link.id}>
        <PortalShell />
      </TeacherProviders>
    );
  return (
    <RequirePortalTerm key={link.id}>
      <PortalShell />
    </RequirePortalTerm>
  );
}
