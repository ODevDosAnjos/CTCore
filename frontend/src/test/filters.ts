import { screen, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";

// RNF-51: os filtros ficam no botão "Filtros", cada um um grupo de caixas de escolha múltipla.
export async function openFilters(user: UserEvent, name: RegExp | string = /^Filtros/) {
  await user.click(screen.getByRole("button", { name }));
  return screen.getByRole("dialog", { name: "Filtros" });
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
