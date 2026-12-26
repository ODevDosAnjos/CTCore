import type { ReactNode } from "react";
import { href, type Contexto } from "./contexto";
import temaInline from "./tema.inline.js?raw";
import documentoInline from "./documento.inline.js?raw";
import { t, valor } from "./t";

export const botao = "inline-flex h-10 items-center justify-center rounded-md px-4 text-base font-medium";
export const botaoMarca = `${botao} bg-brand text-brand-foreground hover:opacity-90`;
export const botaoContorno = `${botao} border border-input bg-card text-foreground hover:bg-accent`;

type Props = { chave: string; slug: string; ctx: Contexto; children: ReactNode };

const colunas = (ctx: Contexto): [string, [string, string][]][] => [
  ["nav.produto", [["nav.funcionalidades", href(ctx, "funcionalidades")], ["nav.precos", href(ctx, "precos")]]],
  ["nav.paraAlunos", [["nav.recibo", href(ctx, "recibo")]]],
  ["nav.empresa", [["nav.contato", href(ctx, "contato")], ["nav.termos", href(ctx, "termos")], ["nav.privacidade", href(ctx, "privacidade")]]],
];

export function Layout({ chave, slug, ctx, children }: Props) {
  const titulo = t(`${chave}.titulo`);
  const descricao = t(`${chave}.descricao`);
  const url = `${ctx.siteUrl}${slug === "404" ? "/404.html" : slug ? `/${slug}/` : "/"}`;
  const imagem = `${ctx.siteUrl}/og.png`;
  const link = "text-muted-foreground hover:text-foreground hover:underline";
  const coluna = (nome: string, itens: [string, string][]) => (
    <div key={nome}>
      <h2 className="text-lg">{t(nome)}</h2>
      <ul className="mt-2 space-y-1">
        {itens.map(([rotulo, destino]) => (
          <li key={rotulo}>
            <a className={link} href={destino}>{t(rotulo)}</a>
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <html lang="pt-BR">
      <head>
        <meta charSet="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>{titulo}</title>
        <meta name="description" content={descricao} />
        <link rel="canonical" href={url} />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content={t("marca.nome")} />
        <meta property="og:locale" content="pt_BR" />
        <meta property="og:title" content={titulo} />
        <meta property="og:description" content={descricao} />
        <meta property="og:url" content={url} />
        <meta property="og:image" content={imagem} />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={titulo} />
        <meta name="twitter:description" content={descricao} />
        <meta name="twitter:image" content={imagem} />
        <script dangerouslySetInnerHTML={{ __html: temaInline }} />
        {ctx.css && <style dangerouslySetInnerHTML={{ __html: ctx.css }} />}
        {ctx.cssHref && <link rel="stylesheet" href={ctx.cssHref} />}
      </head>
      <body className="min-h-screen bg-background font-sans text-foreground">
        <a href="#conteudo" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:rounded-md focus:bg-card focus:p-2">{t("geral.irParaConteudo")}</a>
        <header className="border-b border-border bg-card">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3 sm:px-8">
            <a href={href(ctx, "")} aria-label={t("geral.paginaInicial")} className="flex items-center gap-2 font-heading text-2xl font-semibold">
              <span aria-hidden="true" className="grid size-8 place-items-center rounded-md bg-brand text-lg text-brand-foreground">{t("marca.sigla")}</span>
              <span aria-hidden="true">{t("marca.nome")}</span>
            </a>
            <nav aria-label={t("geral.principal")} className="order-3 w-full sm:order-none sm:w-auto">
              <ul className="flex flex-wrap items-center gap-x-5 gap-y-1">
                <li><a className={link} href={href(ctx, "funcionalidades")}>{t("nav.funcionalidades")}</a></li>
                <li><a className={link} href={href(ctx, "precos")}>{t("nav.precos")}</a></li>
                <li><a className={link} href={`${ctx.appUrl}/entrar`}>{t("nav.entrar")}</a></li>
              </ul>
            </nav>
            <a className={botaoMarca} href={`${ctx.appUrl}/cadastro`}>{t("nav.criar")}</a>
          </div>
        </header>
        <main id="conteudo" className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-8 sm:py-14">{children}</main>
        <footer className="border-t border-border bg-card">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-8 md:grid-cols-4">
            <div>
              <p className="font-heading text-2xl font-semibold">{t("marca.nome")}</p>
              <p className="mt-2 text-muted-foreground">{t("marca.descricao")}</p>
              <p className="mt-1 text-muted-foreground">{t("marca.suporte")}</p>
            </div>
            {colunas(ctx).map(([nome, itens]) => coluna(nome, itens))}
          </div>
        </footer>
      </body>
    </html>
  );
}

// Termos de uso e Política de privacidade: título, versão e seções.
const KIND = { termos: "TERMS", privacidade: "PRIVACY" } as const;

export function Documento({ chave, ctx }: { chave: "termos" | "privacidade"; ctx: Contexto }) {
  return (
    <article className="max-w-3xl" data-documento={`${ctx.appUrl}/api/v1/public/documents/${KIND[chave]}`} data-modelo={t("geral.versaoDocumento")}>
      <h1 className="text-4xl">{t(`${chave}.h1`)}</h1>
      <p data-versao className="mt-2 text-muted-foreground">{t(`${chave}.versao`)}</p>
      {valor<{ titulo: string; texto: string }[]>(`${chave}.secoes`).map((s) => (
        <section key={s.titulo} className="mt-8">
          <h2 className="text-2xl">{s.titulo}</h2>
          <p className="mt-2">{s.texto}</p>
        </section>
      ))}
      <script dangerouslySetInnerHTML={{ __html: documentoInline }} />
    </article>
  );
}
