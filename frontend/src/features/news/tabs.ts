export type NewsTab = "novidades" | "em-breve" | "sugestoes";

/** D2: Sugestões só entra quando a issue 797 a ligar (`suggestions`) e só para Coordenador e Administrador. */
export function newsTabs(role: string | undefined, { suggestions }: { suggestions: boolean }): NewsTab[] {
  const tabs: NewsTab[] = ["novidades", "em-breve"];
  if (suggestions && (role === "COORDINATOR" || role === "ADMINISTRATOR")) tabs.push("sugestoes");
  return tabs;
}
