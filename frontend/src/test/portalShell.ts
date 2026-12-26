import { screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";

/** Moldura do portal (#88) para os testes que montam o portal sem fazer login no mock: organização sem logo, portal completo, 2 avisos. */
export const portalShellOk = http.get("/api/v1/portal/shell", () =>
  HttpResponse.json({ organization: { name: "Academia Alfa", logoUrl: null }, reduced: false, unreadAnnouncements: 2 }),
);

/** issue 789: o Professor que abre endereço de gestão cai no Início dele, dentro da moldura do portal (aba Início marcada), sem o estado de área indisponível. */
export async function expectTeacherAtHome() {
  const bar = await screen.findByRole("navigation", { name: "Portal" });
  await waitFor(() => expect(within(bar).getByRole("link", { name: /Início/ })).toHaveAttribute("aria-current", "page"));
  expect(screen.queryByRole("heading", { name: "Esta área não está disponível para o seu perfil" })).toBeNull();
}
