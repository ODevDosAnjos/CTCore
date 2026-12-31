import { canAccess, hrefOf, routeById, routes } from "@/routes";
import type { FunctionMap, PermissionMap } from "@/features/permissions/types";

// RF-BUS-01 (D6): telas e ações achadas no cliente, por nome e sinônimos. O catálogo sai do mapa de rotas (itens do menu que já têm tela);
// as ações de criar são fixas. Nomes em pt-BR.json: menu.items.<id> e search.screens.<id> (telas); search.actions.<id>.label e .words (ações).
const ACTIONS = ["enrollment", "teacherNew", "classNew", "newAnnouncement", "graduationBatch"];

export interface ScreenHit {
  id: string;
  kind: "screen" | "action";
  label: string;
  href: string;
}

/** Sem acento nem maiúscula, como o servidor compara. */
export const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

export function searchScreens(term: string, role: string | undefined, permissions: PermissionMap | undefined, t: (key: string) => string, functions?: FunctionMap): ScreenHit[] {
  const words = fold(term).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const entries = [
    ...routes.filter((r) => r.item && !r.item.state).map((r) => ({ id: r.id, kind: "screen" as const, label: t(`menu.items.${r.id}`), extra: t(`search.screens.${r.id}`) })),
    ...ACTIONS.map((id) => ({ id, kind: "action" as const, label: t(`search.actions.${id}.label`), extra: t(`search.actions.${id}.words`) })),
  ];
  return entries
    .filter((e) => canAccess(routeById(e.id), role, permissions, functions))
    .filter((e) => {
      const hay = fold(`${e.label} ${e.extra}`);
      return words.every((w) => hay.includes(w));
    })
    .map((e) => ({ id: e.id, kind: e.kind, label: e.label, href: hrefOf(e.id) }));
}

// RF-BUS-02 (D1, D2): com o campo vazio, listas fixas (não há registro de uso); só o que tem tela e o perfil acessa.
const POPULAR = ["collections", "students", "agenda", "graduation"];
const QUICK = ["enrollment", "newAnnouncement", "classNew", "teacherNew"];

const fixed = (ids: string[], kind: ScreenHit["kind"], label: (id: string) => string, role: string | undefined, permissions: PermissionMap | undefined): ScreenHit[] =>
  ids.filter((id) => canAccess(routeById(id), role, permissions)).map((id) => ({ id, kind, label: label(id), href: hrefOf(id) }));

export const popularScreens = (role: string | undefined, permissions: PermissionMap | undefined, t: (key: string) => string) =>
  fixed(POPULAR, "screen", (id) => t(`menu.items.${id}`), role, permissions);

export const quickActions = (role: string | undefined, permissions: PermissionMap | undefined, t: (key: string) => string) =>
  fixed(QUICK, "action", (id) => t(`search.actions.${id}.label`), role, permissions);
