import { Link, type To } from "react-router";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import type { NavGroup } from "./AppLayout";
import { BrandMark } from "./BrandMark";
import { Breadcrumb, backOf } from "./Breadcrumb";
import type { TrailPart } from "./screenTrail";

export interface TopbarProps {
  groups: NavGroup[];
  activeId: string;
  /** Item do cabeçalho do celular; padrão é o `activeId`. */
  mobileActiveId?: string;
  org?: string;
  /** Seletor de unidade: a versão do desktop (botão e lista) ou a do celular (botão e folha). */
  unit?: (variant: "desktop" | "mobile" | "compact") => ReactNode;
  bell?: ReactNode;
  userMenu?: ReactNode;
  /** Trechos da migalha depois do item ativo; o último é a tela atual. */
  trail?: TrailPart[];
  /** Destino do link do item ativo na migalha (a lista com a consulta). */
  list?: To;
}

// Barra de cima. Desktop (md+), numa só linha: trilha, unidade, sino e conta (tema, troca de vínculo e sair ficam no menu da conta).
// Celular: seta de voltar (fora do Início; com trilha, ao trecho anterior, D5 da issue 788), marca, título e unidade à esquerda; sino à direita; a conta fica no menu em tela cheia.
// A busca entra com a issue 125 e a ajuda com a issue 126 (RNF-57: nada desabilitado).
export function Topbar({ groups, activeId, mobileActiveId = activeId, org, unit, bell, userMenu, trail, list }: TopbarProps) {
  const { t } = useTranslation();
  const desktopUnit = unit?.("desktop");
  const mobileUnit = unit?.("compact");
  const title = groups.flatMap((g) => g.items).find((i) => i.id === mobileActiveId)?.label;
  return (
    <header className="flex flex-nowrap items-center gap-1 border-b px-4 py-2 md:gap-2">
      <div className="hidden min-w-0 flex-1 md:block">
        <Breadcrumb groups={groups} activeId={activeId} trail={trail} list={list} />
      </div>
      <div className="hidden min-w-0 md:flex">{desktopUnit}</div>
      <div className="flex min-w-0 flex-1 items-center gap-2 md:hidden">
        {mobileActiveId !== "home" && (
          <Button asChild variant="ghost" size="icon" className="shrink-0">
            <Link to={backOf(groups, activeId, trail, list)} aria-label={t(trail?.length ? "layout.backTrail" : "layout.back")}>
              <ArrowLeft aria-hidden="true" />
            </Link>
          </Button>
        )}
        <BrandMark org={org} compact className="shrink-0" />
        <div className="flex min-w-0 flex-col leading-tight">
          {title && <span className="truncate text-base font-semibold">{title}</span>}
          {mobileUnit}
        </div>
      </div>
      {bell}
      <span aria-hidden="true" className="mx-1 hidden h-6 w-px bg-border md:block" />
      <div className="hidden md:block">{userMenu}</div>
    </header>
  );
}
