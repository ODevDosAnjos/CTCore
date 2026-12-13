import type { Locator, Page } from "@playwright/test";

// #895: a gaveta tem uma ação visível no rodapé e as outras no "⋯" ("Ações de <título>"); abre a ação por onde ela estiver.
export async function acaoDaGaveta(page: Page, gaveta: Locator, nome: string) {
  const botao = gaveta.getByRole("button", { name: nome, exact: true });
  const mais = gaveta.getByRole("button", { name: /^Ações de / });
  await botao.or(mais).first().waitFor();
  if (await botao.count()) return botao.click();
  await mais.click();
  await page.getByRole("menuitem", { name: nome, exact: true }).click();
}
