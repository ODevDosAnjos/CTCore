import { Outlet } from "react-router";
import { useTranslation } from "react-i18next";
import { AppLayout, type NavGroup } from "@/components/layout/AppLayout";
import { RouteProgress } from "@/components/layout/RouteProgress";
import { UserMenu } from "@/components/layout/UserMenu";
import { ToastProvider } from "@/components/ui/toast";
import { LogoutError } from "@/features/auth/LogoutButton";
import { useSession } from "@/features/auth/SessionProvider";
import { useLogout } from "@/features/auth/useLogout";
import { hrefOf } from "@/routes";

// RF-PNL-01 (RNF-43): moldura do painel da plataforma, montada uma vez pela rota-pai (RoleShell). Menu só com o que existe (RNF-57); o servidor é a barreira.
export function PlatformShell() {
  const { t } = useTranslation();
  const { state } = useSession();
  const side = useLogout();
  const account = state.status === "ready" ? state.session.account : undefined;
  const role = state.status === "ready" ? state.session.platform?.role : undefined;
  const roleLabel = role ? t(`platform.roles.${role}`) : undefined;
  const groups: NavGroup[] = [{ id: "home", label: t("menu.groups.home"), items: [{ id: "platformHome", label: t("platform.menu.home"), href: hrefOf("platformHome"), icon: "House" }] }];
  return (
    <ToastProvider>
      <RouteProgress />
      <AppLayout
        groups={groups}
        activeId="platformHome"
        org={t("platform.brand")}
        onLogout={side.logout}
        userMenu={<UserMenu name={account?.name || account?.email || ""} roleLabel={roleLabel} onLogout={side.logout} noAccount />}
      >
        <Outlet />
      </AppLayout>
      {side.failed && <LogoutError onRetry={side.logout} />}
    </ToastProvider>
  );
}
