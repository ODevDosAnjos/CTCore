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
  orgImage?: string | null;
  /** Busca global (RF-BUS-01): campo centralizado no desktop e ícone no celular; só a gestão a tem. */
  search?: ReactNode;
  bell?: ReactNode;
  userMenu?: ReactNode;
  /** Trechos da migalha depois do item ativo; o último é a tela atual. */
  trail?: TrailPart[];
  /** Destino do link do item ativo na migalha (a lista com a consulta). */
  list?: To;
}

// Barra de cima. Desktop (md+), numa só linha: trilha, sino e conta (tema, troca de vínculo e sair ficam no menu da conta).
// Celular: seta de voltar (fora do Início; com trilha, ao trecho anterior, D5 da issue 788), marca e título à esquerda; sino à direita; a conta fica no menu em tela cheia.
// A unidade é do alto do menu lateral (issue 891). A busca é a da issue 125 (campo largo no meio no desktop, ícone no celular); a ajuda entra com a issue 126 (RNF-57: nada desabilitado).
export function Topbar({ groups, activeId, mobileActiveId = activeId, org, orgImage, search, bell, userMenu, trail, list }: TopbarProps) {
  const { t } = useTranslation();
  const title = groups.flatMap((g) => g.items).find((i) => i.id === mobileActiveId)?.label;
  return (
    <header className="flex flex-nowrap items-center gap-1 border-b px-4 py-2 md:gap-2">
      <div className="hidden min-w-0 flex-1 md:block">
        <Breadcrumb groups={groups} activeId={activeId} trail={trail} list={list} />
      </div>
      <div className="flex min-w-0 flex-1 items-center gap-2 md:hidden">
        {mobileActiveId !== "home" && (
          <Button asChild variant="ghost" size="icon" className="shrink-0">
            <Link to={backOf(groups, activeId, trail, list)} aria-label={t(trail?.length ? "layout.backTrail" : "layout.back")}>
              <ArrowLeft aria-hidden="true" />
            </Link>
          </Button>
        )}
        <BrandMark org={org} image={orgImage} compact className="shrink-0" />
        <div className="flex min-w-0 flex-col leading-tight">
          {title && <span className="truncate text-base font-semibold">{title}</span>}
        </div>
      </div>
      {search}
      {bell}
      <span aria-hidden="true" className="mx-1 hidden h-6 w-px bg-border md:block" />
      <div className="hidden md:block">{userMenu}</div>
    </header>
  );
}
