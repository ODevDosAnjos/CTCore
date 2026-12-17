import { within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";

type Scope = Pick<ReturnType<typeof within>, "getByRole" | "findByRole">;

/** Escolhe o motivo na lista do `ReasonSelect`; com texto, escolhe "Outro" e digita (o texto só existe no "Outro"). */
export async function pickReason(user: UserEvent, scope: Scope, code: string, text?: string, name: RegExp = /Motivo/) {
  await user.selectOptions(await scope.findByRole("combobox", { name }), code);
  if (text !== undefined) await user.type(scope.getByRole("textbox", { name: /Descreva o Motivo/ }), text);
}
