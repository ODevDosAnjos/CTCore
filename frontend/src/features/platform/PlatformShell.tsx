import { useState } from "react";
import { Outlet, useLocation } from "react-router";
import { useTranslation } from "react-i18next";
import { AppLayout, type NavGroup } from "@/components/layout/AppLayout";
import { RouteProgress } from "@/components/layout/RouteProgress";
import { ScreenTrailContext, type ScreenTrail } from "@/components/layout/screenTrail";
import { UserMenu } from "@/components/layout/UserMenu";
import { ToastProvider } from "@/components/ui/toast";
import { LogoutError } from "@/features/auth/LogoutButton";
import { useSession } from "@/features/auth/SessionProvider";
import { useLogout } from "@/features/auth/useLogout";
import { findRoute, hrefOf, routeById } from "@/routes";

// RF-PNL-01 (RNF-43): moldura do painel da plataforma, montada uma vez pela rota-pai (RoleShell). Menu só com o que existe (RNF-57); o servidor é a barreira.
export function PlatformShell() {
  const { t } = useTranslation();
  const { state } = useSession();
  const side = useLogout();
  const account = state.status === "ready" ? state.session.account : undefined;
  const role = state.status === "ready" ? state.session.platform?.role : undefined;
  const roleLabel = role ? t(`platform.roles.${role}`) : undefined;
  const { pathname } = useLocation();
  // RNF-59: a ficha conta à moldura o nome da organização, que só existe depois do GET.
  const [screenTrail, setScreenTrail] = useState<ScreenTrail>();
  const trailKey = findRoute(pathname)?.trail;
  const MENU = { platformHome: "home", platformOrganizations: "organizations", platformNotices: "notices", platformCoupons: "coupons", platformPrices: "prices", platformCatalog: "catalog", platformDocuments: "documents", platformSuggestions: "suggestions", platformTeam: "team" } as const;
  const item = (id: keyof typeof MENU, icon: string) => ({ id, label: t(`platform.menu.${MENU[id]}`), href: hrefOf(id), icon });
  const groups: NavGroup[] = [{ id: "platform", label: t("platform.brand"), icon: "Building2", items: [item("platformHome", "House"), item("platformOrganizations", "Building2"), ...(role === "OWNER" ? [item("platformNotices", "Megaphone"), item("platformCoupons", "Ticket"), item("platformPrices", "Wallet"), item("platformCatalog", "LayoutGrid"), item("platformDocuments", "FileText")] : []), item("platformSuggestions", "Lightbulb"), ...(role === "OWNER" ? [item("platformTeam", "Users")] : [])] }];
  const activeId = pathname.startsWith(routeById("platformTeam").path) ? "platformTeam" : pathname.startsWith(routeById("platformSuggestions").path) ? "platformSuggestions" : pathname.startsWith(routeById("platformNotices").path) ? "platformNotices" : pathname.startsWith(routeById("platformCoupons").path) ? "platformCoupons" : pathname.startsWith(routeById("platformPrices").path) ? "platformPrices" : pathname.startsWith(routeById("platformCatalog").path) ? "platformCatalog" : pathname.startsWith(routeById("platformDocuments").path) ? "platformDocuments" : pathname.startsWith(routeById("platformOrganizations").path) ? "platformOrganizations" : "platformHome";
  return (
    <ToastProvider>
      <RouteProgress />
      <AppLayout
        groups={groups}
        activeId={activeId}
        trail={screenTrail?.parts.length ? screenTrail.parts : trailKey ? [{ label: t(trailKey) }] : undefined}
        list={screenTrail?.list}
        org={t("platform.brand")}
        onLogout={side.logout}
        userMenu={<UserMenu name={account?.name || account?.email || ""} roleLabel={roleLabel} onLogout={side.logout} noAccount />}
      >
        <ScreenTrailContext.Provider value={setScreenTrail}>
          <Outlet />
        </ScreenTrailContext.Provider>
      </AppLayout>
      {side.failed && <LogoutError onRetry={side.logout} />}
    </ToastProvider>
  );
}
