import { CalendarDays, House, Bell, Megaphone, User, Wallet, type LucideIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router";
import { cn } from "@/lib/utils";
import { useOptionalPermissions } from "@/features/permissions/usePermissions";
import { canAccess, portalTabs, routeById, type PortalTabDef } from "@/routes";

const ICONS: Record<PortalTabDef["icon"], LucideIcon> = { House, CalendarDays, Wallet, Bell, User, Megaphone };

const ring = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Contador de avisos: 99+ acima de 99, some em zero. */
function Count({ count, className }: { count: number; className?: string }) {
  const { t } = useTranslation();
  if (count <= 0) return null;
  const shown = count > 99 ? "99+" : String(count);
  return (
    <span className={cn("min-w-5 rounded-full bg-brand px-1 text-center text-xs font-semibold text-brand-foreground", className)}>
      <span aria-hidden="true">{shown}</span>
      <span className="sr-only">{t("portalShell.unread", { count: shown })}</span>
    </span>
  );
}

// Abas do portal: na barra escura a partir de 768 px e embaixo, com ícone e nome curto, abaixo disso. Início, Agenda e Avisos somem no reduzido (RN-POR-08).
// As abas saem do mapa de rotas por perfil (issue 789); a do Professor some sem a permissão da rota (ex.: Enviar comunicado).
export function PortalTabs({ reduced, count, variant, role }: { reduced: boolean; count: number; variant: "bar" | "bottom"; role?: string }) {
  const { t } = useTranslation();
  const bar = variant === "bar";
  const { pathname } = useLocation();
  const permissions = useOptionalPermissions()?.permissions;
  const tabs = portalTabs.filter((tab) => !!role && tab.roles.includes(role) && !(reduced && tab.full) && canAccess(routeById(tab.routeId), role, permissions));
  return (
    <nav
      aria-label={t(bar ? "portalShell.nav" : "portalShell.navBottom")}
      className={bar ? "hidden h-full gap-1 md:flex md:flex-1" : "fixed inset-x-0 bottom-0 z-10 flex border-t bg-background md:hidden"}
    >
      {tabs.map(({ id, routeId, icon }) => {
        const to = routeById(routeId).path;
        const Icon = ICONS[icon];
        // Minha conta e Pedidos são parte de Minhas informações (canvas PortalConta e PortalPedidos): a aba continua ativa. Sub-endereços (aula, ficha) mantêm a aba da mãe.
        const active = pathname === to || (to !== "/" && pathname.startsWith(`${to}/`)) || (id === "info" && (pathname === "/conta" || pathname === "/portal/pedidos"));
        return (
          <Link
            key={routeId}
            to={to}
            aria-current={active ? "page" : undefined}
            className={cn(
              ring,
              bar
                ? "inline-flex h-full items-center gap-2 border-b-[3px] border-transparent px-3 text-sm text-sidebar-foreground/70 hover:text-sidebar-foreground aria-[current=page]:border-brand aria-[current=page]:font-semibold aria-[current=page]:text-sidebar-foreground"
                : "relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs text-muted-foreground aria-[current=page]:font-semibold aria-[current=page]:text-foreground",
            )}
          >
            {!bar && <Icon aria-hidden="true" className="size-5" />}
            {t(bar ? `portalShell.tabs.${id}` : `portalShell.tabsShort.${id}`)}
            {id === "notices" && count > 0 && " "}
            {id === "notices" && <Count count={count} className={bar ? undefined : "absolute right-1/4 top-1"} />}
          </Link>
        );
      })}
    </nav>
  );
}
