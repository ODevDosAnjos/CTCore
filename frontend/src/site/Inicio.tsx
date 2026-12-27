import { botaoContorno, botaoMarca } from "./Layout";
import { href, type Contexto } from "./contexto";
import { t, valor } from "./t";

const recursos = valor<{ titulo: string; texto: string }[]>("inicio.recursos");

export function Inicio({ ctx }: { ctx: Contexto }) {
  return (
    <>
      <section className="max-w-3xl">
        <p className="text-muted-foreground">{t("inicio.etiqueta")}</p>
        <h1 className="mt-3 text-5xl sm:text-6xl">
          {t("inicio.titulo1")} <span className="text-brand">{t("inicio.titulo2")}</span>
        </h1>
        <p className="mt-4 text-lg">{t("inicio.texto")}</p>
        <p className="mt-6 flex flex-wrap gap-3">
          <a className={botaoMarca} href={`${ctx.appUrl}/cadastro`}>{t("nav.criar")}</a>
          <a className={botaoContorno} href={href(ctx, "precos")}>{t("inicio.precoLink")}</a>
        </p>
      </section>
      <section className="mt-14">
        <h2 className="text-3xl">{t("inicio.recursosTitulo")}</h2>
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {recursos.map((r) => (
            <li key={r.titulo} className="rounded-card border border-border bg-card p-5">
              <h3 className="text-xl">{r.titulo}</h3>
              <p className="mt-2 text-muted-foreground">{r.texto}</p>
            </li>
          ))}
        </ul>
      </section>
      <section className="mt-14 rounded-card border border-border bg-surface-soft p-6">
        <h2 className="text-3xl">{t("inicio.precoTitulo")}</h2>
        <p className="mt-2 max-w-2xl">{t("inicio.precoTexto")}</p>
        <p className="mt-4">
          <a className={botaoContorno} href={href(ctx, "precos")}>{t("inicio.precoLink")}</a>
        </p>
      </section>
    </>
  );
}
