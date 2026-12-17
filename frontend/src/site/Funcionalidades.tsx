import { t, valor } from "./t";

const areas = valor<{ titulo: string; texto: string; tags: string[] }[]>("funcionalidades.areas");

export function Funcionalidades() {
  return (
    <>
      <h1 className="text-4xl">{t("funcionalidades.h1")}</h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">{t("funcionalidades.texto")}</p>
      <ul className="mt-8 grid gap-4 md:grid-cols-2">
        {areas.map((a) => (
          <li key={a.titulo} className="rounded-card border border-border bg-card p-5">
            <h2 className="text-2xl">{a.titulo}</h2>
            <p className="mt-2">{a.texto}</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {a.tags.map((tag) => (
                <li key={tag} className="rounded-full bg-neutral px-3 py-0.5 text-sm text-neutral-foreground">{tag}</li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </>
  );
}
