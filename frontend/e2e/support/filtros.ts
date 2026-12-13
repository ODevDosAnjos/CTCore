import type { Locator } from "@playwright/test";

// Com mais de três filtros só a primeira seção do painel abre sozinha: abre as demais para o teste ver todas.
export async function openAllSections(dialog: Locator) {
  const closed = dialog.getByRole("button", { expanded: false, disabled: false });
  while ((await closed.count()) > 0) await closed.first().click();
}
