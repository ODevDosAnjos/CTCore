import { useRef, useState } from "react";
import { Lock } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Outlet } from "react-router";
import { RouteProgress } from "@/components/layout/RouteProgress";
import { ToastProvider } from "@/components/ui/toast";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { useHasManyLinks } from "@/features/auth/ChooseLinkTrigger";
import { LogoutError } from "@/features/auth/LogoutButton";
import { useLogout } from "@/features/auth/useLogout";
import { useSession } from "@/features/auth/SessionProvider";
import { useAccountPhoto } from "@/features/account/useAccount";
import { read, write } from "@/features/units/UnitScopeProvider";
import { UserMenu } from "@/components/layout/UserMenu";
import { useFocusOnRoute } from "@/components/layout/useFocusOnRoute";
import { useRouteFade } from "@/components/layout/useRouteFade";
import { PortalUnitBrand } from "./PortalUnitBrand";
import { PortalTabs } from "./PortalTabs";
import { PortalShellContext, useLoadPortalShell } from "./usePortalShell";

// RF-POR-01, RNF-43: moldura única do portal, rota-pai montada uma vez (a leitura e o relógio são dela; só a área central troca) (barra escura com a marca, abas e menu da conta; abas embaixo no celular; o contador de avisos fica só na aba Avisos). Agenda e Avisos somem no portal reduzido (RN-POR-08).
export function PortalShell() {
  const { t } = useTranslation();
  const { state } = useSession();
  const photo = useAccountPhoto();
  const out = useLogout();
  const many = useHasManyLinks();
  const main = useRef<HTMLElement>(null);
  useFocusOnRoute(main);
  const fade = useRef<HTMLDivElement>(null);
  useRouteFade(fade);
  const session = state.status === "ready" ? state.session : undefined;
  // issue 954 (D8): a unidade escolhida na barra fica guardada no navegador, por vínculo.
  const unitKey = `ctcore.portalUnit.${session?.activeLinkId ?? ""}`;
  const [picked, setPicked] = useState<{ key: string; value: string }>();
  const unitId = picked?.key === unitKey ? picked.value : (read(unitKey) ?? undefined);
  const selectUnit = (value: string) => {
    write(unitKey, value);
    setPicked({ key: unitKey, value });
  };
  const shell = useLoadPortalShell(unitId);
  const role = session?.links.find((l) => l.id === session.activeLinkId)?.role;
  const data = shell.data;
  const reduced = data?.reduced ?? false;
  const count = data?.unreadAnnouncements ?? 0;
  const name = session?.account.name || session?.account.email;
  const roleName = role ? t(`chooseLink.roles.${role}`) : "";
  const roleLabel = reduced ? t("portalShell.inactive", { role: roleName }) : roleName;
  return (
    <PortalShellContext.Provider value={shell}>
    <ToastProvider>
    <RouteProgress />
    <div className="flex min-h-screen flex-col">
      <a
        href="#conteudo"
        onClick={(e) => {
          e.preventDefault();
          main.current?.focus();
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:ring-2 focus:ring-ring"
      >
        {t("portalShell.skip")}
      </a>
      <header className="bg-sidebar text-sidebar-foreground">
        <div className="mx-auto flex h-14 w-full max-w-280 items-center gap-4 px-4 md:h-16">
          <PortalUnitBrand units={data?.units ?? []} selected={unitId} onSelect={selectUnit} home={reduced ? "/portal/financeiro" : "/"} fallback={t("app.name")} />
          <PortalTabs reduced={reduced} count={count} variant="bar" role={role} />
          <div className="ml-auto flex shrink-0 items-center gap-2">
            {name && role && <UserMenu bar name={name} roleLabel={roleLabel} onLogout={out.logout} switchLink={many} {...photo} />}
          </div>
        </div>
      </header>

      {reduced && (
        <p role="status" className="flex items-center gap-2 border-b bg-muted px-4 py-2 text-sm">
          <Lock aria-hidden="true" className="size-4 shrink-0" />
          {t("portalShell.reduced")}
        </p>
      )}
      <main id="conteudo" ref={main} tabIndex={-1} className="mx-auto w-full max-w-280 flex-1 px-4 pb-20 pt-6 focus:outline-none md:pb-6">
        <div ref={fade} data-route-fade>
          {shell.status === "loading" ? <LoadingState /> : shell.status === "forbidden" ? <ForbiddenState /> : shell.status === "error" ? <ErrorState onRetry={shell.retry} /> : <Outlet />}
        </div>
      </main>
      <PortalTabs reduced={reduced} count={count} variant="bottom" role={role} />
      {out.failed && <LogoutError onRetry={out.logout} />}
    </div>
    </ToastProvider>
    </PortalShellContext.Provider>
  );
}
