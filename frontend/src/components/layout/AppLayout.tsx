import { useRef, type ReactNode } from "react";
import type { To } from "react-router";
import { useTranslation } from "react-i18next";
import { MobileTabs, type NavTab } from "./MobileTabs";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import type { TrailPart } from "./screenTrail";
import { useFocusOnRoute } from "./useFocusOnRoute";
import { useRouteFade } from "./useRouteFade";
import { useSidebarCollapsed } from "./useSidebarCollapsed";

export type NavItem = { id: string; label: string; href: string; icon?: string };
export type NavGroup = { id: string; label: string; icon?: string; items: NavItem[] };

// A tela passa os grupos e o id ativo, e os itens são links do roteador.
// Moldura da gestão: menu lateral escuro (desktop); no celular, barra de cima, abas embaixo e menu em tela cheia.
export function AppLayout({
  groups,
  activeId,
  mobileActiveId = activeId,
  unit,
  search,
  bell,
  userMenu,
  org,
  orgImage,
  unitIsBrand,
  roleLabel,
  badges,
  trail,
  list,
  tabs = [],
  onLogout,
  switchLink,
  notice,
  banners,
  children,
}: {
  groups: NavGroup[];
  activeId: string;
  /** Item marcado no celular (cabeçalho e abas); no "sem acesso" fica o Início, como no canvas (D7). */
  mobileActiveId?: string;
  /** Seletor de unidade, no alto do menu: "side" (aberto), "rail" (recolhido) ou "mobile" (tela cheia). */
  unit?: (variant: "side" | "rail" | "mobile") => ReactNode;
  /** Busca global na barra de cima (RF-BUS-01). */
  search?: ReactNode;
  bell?: ReactNode;
  userMenu?: ReactNode;
  org?: string;
  /** Foto da unidade no lugar da inicial da marca (issue 954). */
  orgImage?: string | null;
  /** O seletor de unidade é a marca do menu (issue 954): a marca não se repete acima dele. */
  unitIsBrand?: boolean;
  roleLabel?: string;
  badges?: Record<string, number>;
  trail?: TrailPart[];
  /** Destino do link do item ativo na trilha (a lista com a consulta). */
  list?: To;
  tabs?: NavTab[];
  onLogout?: () => void;
  /** Mais de um vínculo: o menu do celular traz "Trocar academia ou área". */
  switchLink?: boolean;
  /** Faixa que não fecha, acima da barra do topo (ex.: situação da assinatura). */
  notice?: ReactNode;
  /** Faixas de aviso entre a barra do topo e a tela (ex.: pagamentos desconectados). */
  banners?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const [collapsed, toggle] = useSidebarCollapsed();
  const main = useRef<HTMLElement>(null);
  useFocusOnRoute(main);
  const fade = useRef<HTMLDivElement>(null);
  useRouteFade(fade);
  const side = { groups, activeId, org, orgImage, unitIsBrand, roleLabel, badges, onLogout, switchLink };
  return (
    <div className="min-h-screen md:flex">
      <a
        href="#conteudo"
        onClick={(e) => {
          e.preventDefault();
          main.current?.focus();
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:ring-2 focus:ring-ring"
      >
        {t("layout.skip")}
      </a>
      <aside className="sticky top-0 z-30 hidden h-screen shrink-0 md:block">
        <Sidebar {...side} collapsed={collapsed} onToggle={toggle} unitSlot={unit?.(collapsed ? "rail" : "side")} />
      </aside>
      <div className="min-w-0 flex-1">
        {notice}
        <Topbar groups={groups} activeId={activeId} mobileActiveId={mobileActiveId} org={org} orgImage={orgImage} search={search} bell={bell} userMenu={userMenu} trail={trail} list={list} />
        {banners}
        <main id="conteudo" ref={main} tabIndex={-1} className="px-4 py-6 pb-20 focus:outline-none md:pb-6">
          <div ref={fade} data-route-fade>
            {children}
          </div>
        </main>
        <MobileTabs tabs={tabs} {...side} activeId={mobileActiveId} unitSlot={unit?.("mobile")} />
      </div>
    </div>
  );
}
