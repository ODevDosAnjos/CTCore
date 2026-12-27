import type { NavTab } from "@/components/layout/MobileTabs";
import { menuCatalog } from "./menuCatalog";
import type { PermissionMap } from "./types";

// D5/D6: abas do celular da gestão; a aba some sem permissão (a mesma do menu) e também some se a tela ainda não existe.
// O Professor não passa por aqui: a moldura dele é a do portal, com as abas do mapa (issue 789).
const IDS = ["home", "students", "agenda", "collections"];

export function buildTabs(permissions: PermissionMap, t: (key: string) => string): NavTab[] {
  const all = menuCatalog.flatMap((g) => g.items);
  return IDS.flatMap((id) => {
    const i = all.find((x) => x.id === id);
    if (!i || permissions[i.permission] === "NONE" || !i.available) return [];
    return [{ id, label: t(`layout.tabs.${id}`), href: i.href, icon: i.icon }];
  });
}
