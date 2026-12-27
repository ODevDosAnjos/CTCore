import { Fragment } from "react";
import { Link, type To } from "react-router";
import { ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { NavGroup } from "./AppLayout";
import type { TrailPart } from "./screenTrail";

const Sep = () => (
  <li aria-hidden="true">
    <ChevronRight className="size-4" />
  </li>
);

// A trilha vem dos grupos do menu e do item ativo: "Grupo › Tela" (o grupo some quando é só o Início).
// Com `trail`, o item vira link (para `list`, se vier: a lista com a consulta) e os trechos seguem; o último é a tela atual.
export function Breadcrumb({ groups, activeId, trail, list, label }: { groups: NavGroup[]; activeId: string; trail?: TrailPart[]; list?: To; /** Nome da região; padrão "Você está em". */ label?: string }) {
  const { t } = useTranslation();
  const group = groups.find((g) => g.items.some((i) => i.id === activeId));
  const item = group?.items.find((i) => i.id === activeId);
  if (!group || !item) return null;
  const single = group.items.length === 1 && group.id === item.id;
  const parts = trail ?? [];
  return (
    <nav aria-label={label ?? t("layout.breadcrumb")} className="min-w-0">
      <ol className="flex items-center gap-1 text-sm text-muted-foreground">
        {!single && (
          <>
            <li className="truncate">{group.label}</li>
            <Sep />
          </>
        )}
        {parts.length ? (
          <>
            <li className="truncate">
              <Link to={list ?? item.href} className="hover:underline">
                {item.label}
              </Link>
            </li>
            {parts.map((p, i) => (
              <Fragment key={i}>
                <Sep />
                {i === parts.length - 1 ? (
                  <li aria-current="page" className="truncate font-medium text-foreground">
                    {p.label}
                  </li>
                ) : (
                  <li className="truncate">
                    {p.to ? (
                      <Link to={p.to} className="hover:underline">
                        {p.label}
                      </Link>
                    ) : (
                      p.label
                    )}
                  </li>
                )}
              </Fragment>
            ))}
          </>
        ) : (
          <li aria-current="page" className="truncate font-medium text-foreground">
            {item.label}
          </li>
        )}
      </ol>
    </nav>
  );
}

/** Seta de voltar do celular (D5): o trecho anterior da trilha; sem trilha, o Início. */
export function backOf(groups: NavGroup[], activeId: string, trail?: TrailPart[], list?: To): To {
  if (!trail?.length) return "/";
  const prev = trail.slice(0, -1).reverse().find((p) => p.to)?.to;
  return prev ?? list ?? groups.flatMap((g) => g.items).find((i) => i.id === activeId)?.href ?? "/";
}
