import { useState, type ComponentProps } from "react";
import { Outlet, useLocation } from "react-router";
import { RouteProgress } from "@/components/layout/RouteProgress";
import { ToastProvider } from "@/components/ui/toast";
import { useTranslation } from "react-i18next";
import { ErrorState, LoadingState } from "@/components/states";
import { AppLayout } from "@/components/layout/AppLayout";
import { UserMenu } from "@/components/layout/UserMenu";
import { ScreenTrailContext, type ScreenTrail } from "@/components/layout/screenTrail";
import { useAccountPhoto } from "@/features/account/useAccount";
import { AreaUnavailablePage } from "@/features/auth/AreaUnavailablePage";
import { useHasManyLinks } from "@/features/auth/ChooseLinkTrigger";
import { LogoutError } from "@/features/auth/LogoutButton";
import { GlobalSearch } from "@/features/search/GlobalSearch";
import { useLogout } from "@/features/auth/useLogout";
import { useSession } from "@/features/auth/SessionProvider";
import { hasUnseen, newsContent } from "@/features/news/content";
import { BellButton } from "@/features/notifications/BellButton";
import { ReadOnlyProvider } from "@/features/subscription/ReadOnlyContext";
import { SupportBanner, SupportReason } from "@/features/support/SupportMode";
import { SubscriptionBanner } from "@/features/subscription/SubscriptionBanner";
import { PlatformNoticeBanner } from "@/features/platform/PlatformNoticeBanner";
import { PaymentBanners } from "@/features/units/PaymentBanners";
import { UnitScopeProvider, useUnitScope } from "@/features/units/UnitScopeProvider";
import { UnitSwitcher } from "@/features/units/UnitSwitcher";
import { activeItemOf, canAccess, findRoute, showsConnectionNotice } from "@/routes";
import { buildMenu } from "./buildMenu";
import { buildTabs } from "./buildTabs";
import { usePendingRequests } from "./usePendingRequests";
import { PermissionsContext, useLoadPermissions } from "./usePermissions";

// issue 954 (R15): só o Coordenador vê o nome da organização na marca. Para os demais a marca é a própria unidade: um bloco só, rótulo com uma e seletor com duas ou mais.
// Carregando ou com erro o bloco é o do seletor (que traz o "Tentar de novo"); sem unidade ao alcance, fica a marca do sistema.
function BrandedLayout({ role, org, ...rest }: Omit<ComponentProps<typeof AppLayout>, "unit" | "unitIsBrand" | "orgImage"> & { role?: string }) {
  const scope = useUnitScope();
  const coordinator = role === "COORDINATOR";
  const unit = coordinator ? undefined : scope.units.find((u) => u.id === scope.selected);
  const unitIsBrand = !coordinator && scope.status !== "forbidden" && !(scope.status === "ready" && scope.units.length === 0);
  return (
    <AppLayout
      {...rest}
      org={coordinator ? org : unit?.name}
      orgImage={unit?.coverUrl ?? null}
      unitIsBrand={unitIsBrand}
      unit={(variant) => <UnitSwitcher variant={variant} brand={unitIsBrand} />}
    />
  );
}

// Moldura da gestão (RNF-43): rota-pai montada uma vez, com o menu pelas permissões do servidor (R7); só a área central (`<Outlet />`) troca ao navegar.
// O menu só esconde; a barreira é o servidor (D5). O item ativo e a trilha vêm do mapa de rotas.
export function ManagementShell() {
  const { t } = useTranslation();
  const { state } = useSession();
  const side = useLogout();
  const many = useHasManyLinks();
  const photo = useAccountPhoto();
  const perms = useLoadPermissions();
  const { status, permissions, retry } = perms;
  const { pathname } = useLocation();
  // Trilha que a tela deu (nome do registro, D1 da issue 788); sem ela, o trecho fixo do mapa.
  const [screenTrail, setScreenTrail] = useState<ScreenTrail>();
  const groups = permissions ? buildMenu(permissions, t) : [];
  const pending = usePendingRequests(groups.some((g) => g.items.some((i) => i.id === "requests")));
  if (!permissions) {
    return (
      <main className="mx-auto max-w-md px-4 py-6">
        {status === "loading" ? <LoadingState /> : <ErrorState onRetry={retry} />}
      </main>
    );
  }
  if (groups.length === 0) return <AreaUnavailablePage bare />;
  const link = state.status === "ready" ? state.session.links.find((l) => l.id === state.session.activeLinkId) : undefined;
  // RN-PNL-02: em modo suporte quem está na moldura é a equipe: sem perfil no menu, sem sino e sem trocar de vínculo.
  const support = state.status === "ready" ? state.session.support : undefined;
  const roleLabel = !support && link && ["ADMINISTRATOR", "COORDINATOR"].includes(link.role) ? t(`layout.roles.${link.role}`) : undefined;
  const account = state.status === "ready" ? state.session.account : undefined;
  const accountName = account?.name || account?.email || "";
  const route = findRoute(pathname);
  // Sem acesso à rota, nenhum item fica marcado (CA13).
  const allowed = !!route && canAccess(route, link?.role, permissions);
  const trail = !allowed ? undefined : screenTrail?.parts.length ? screenTrail.parts : route?.trail ? [{ label: t(route.trail) }] : undefined;
  return (
    <PermissionsContext.Provider value={perms}>
      <ToastProvider>
      <RouteProgress />
      <UnitScopeProvider>
        <ReadOnlyProvider>
        <BrandedLayout
          role={link?.role}
          groups={groups}
          activeId={allowed ? activeItemOf(route) : ""}
          mobileActiveId={allowed ? undefined : "home"}
          org={link?.organizationName}
          roleLabel={roleLabel}
          badges={{ requests: pending }}
          trail={trail}
          list={allowed ? screenTrail?.list : undefined}
          tabs={buildTabs(permissions, t)}
          onLogout={side.logout}
          switchLink={many}
          notice={<>{support && <SupportBanner support={support} />}<SubscriptionBanner /><PlatformNoticeBanner /></>}
          // issue 954: o aviso só vale no Início e no Financeiro e só para quem reconecta (escrita em Configurações da unidade, a mesma que o servidor exige).
          banners={allowed && showsConnectionNotice(route) && permissions.UNIT_SETTINGS === "FULL" ? <PaymentBanners coordinator={link?.role === "COORDINATOR"} /> : undefined}
          search={<GlobalSearch />}
          bell={support ? undefined : <BellButton />}
          userMenu={<UserMenu name={accountName} roleLabel={roleLabel} onLogout={side.logout} switchLink={many} newsLink hasNews={hasUnseen(newsContent, account?.newsSeenUntil)} {...photo} />}
        >
          <ScreenTrailContext.Provider value={setScreenTrail}>
            <Outlet />
          </ScreenTrailContext.Provider>
        </BrandedLayout>
        {support && <SupportReason organizationId={support.organizationId} />}
        </ReadOnlyProvider>
        {side.failed && <LogoutError onRetry={side.logout} />}
      </UnitScopeProvider>
      </ToastProvider>
    </PermissionsContext.Provider>
  );
}
