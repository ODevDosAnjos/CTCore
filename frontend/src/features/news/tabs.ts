export type NewsTab = "novidades" | "em-breve" | "sugestoes";

/** RF-AJU-06 (issue 797): Sugestões entra quando `suggestions` está ligado e só para Coordenador e Administrador; o Professor não a vê nem por ?aba=sugestoes. */
export function newsTabs(role: string | undefined, { suggestions }: { suggestions: boolean }): NewsTab[] {
  const tabs: NewsTab[] = ["novidades", "em-breve"];
  if (suggestions && (role === "COORDINATOR" || role === "ADMINISTRATOR")) tabs.push("sugestoes");
  return tabs;
}
