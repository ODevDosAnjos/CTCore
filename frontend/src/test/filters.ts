import { screen, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";

// RNF-51: os filtros ficam no botão "Filtros", cada um um grupo de caixas de escolha múltipla.
// Abre também todas as seções (com mais de três, só a primeira abre sozinha; os testes querem todas à vista).
export async function openFilters(user: UserEvent, name: RegExp | string = /^Filtros/) {
  await user.click(screen.getByRole("button", { name }));
  const dialog = screen.getByRole("dialog", { name: "Filtros" });
  for (const b of within(dialog).queryAllByRole("button", { expanded: false })) await user.click(b);
  return dialog;
}

export const check = (user: UserEvent, dialog: HTMLElement, group: string, option: string) =>
  user.click(within(within(dialog).getByRole("group", { name: group })).getByRole("checkbox", { name: option }));

export const options = (dialog: HTMLElement, group: string) =>
  within(within(dialog).getByRole("group", { name: group })).queryAllByRole("checkbox").map((c) => c.closest("label")!.textContent);

/** Abre o menu "⋯" de uma linha ou cartão (RNF-51) e escolhe a ação pelo nome. */
export async function rowAction(user: UserEvent, scope: HTMLElement | undefined, menu: RegExp | string, item: RegExp | string) {
  await user.click((await within(scope ?? document.body).findAllByRole("button", { name: menu }))[0]);
  await user.click(screen.getByRole("menuitem", { name: item }));
}

/** Liga uma opção do filtro rápido (dentro de "Filtros"; abre o painel se ainda estiver fechado) e deixa o painel aberto. */
export async function pickQuick(user: UserEvent, option: RegExp | string) {
  const dialog = screen.queryByRole("dialog", { name: "Filtros" }) ?? (await openFilters(user));
  await user.click(within(dialog).getByRole("radio", { name: option }));
  return dialog;
}
