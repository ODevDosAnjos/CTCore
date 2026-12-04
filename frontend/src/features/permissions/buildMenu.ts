import type { NavGroup } from "@/components/layout/AppLayout";
import { menuCatalog, type CatalogGroup } from "./menuCatalog";
import type { Permission, PermissionMap } from "./types";

// R7: só entram itens cujo nível não é NONE (com tela), e grupos que ficarem com algum item; ordem do catálogo.
// NOTICE (Administrador em Assinatura) é a faixa de aviso, não o item.
export function buildMenu(
  permissions: PermissionMap,
  t: (key: string) => string,
  catalog: CatalogGroup[] = menuCatalog,
): NavGroup[] {
  const allows = (p: Permission) => !["NONE", "NOTICE"].includes(permissions[p]);
  return catalog
    .map((g) => ({
      id: g.id,
      label: t(`menu.groups.${g.id}`),
      icon: g.icon,
      items: g.items
        .filter((i) => i.available && allows(i.permission))
        .map((i) => ({ id: i.id, label: t(`menu.items.${i.id}`), href: i.href, icon: i.icon })),
    }))
    .filter((g) => g.items.length > 0);
}
