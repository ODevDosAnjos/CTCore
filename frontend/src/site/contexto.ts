// Contexto de uma geração: `dev` serve as páginas em /site/<slug> (teste visual); no build é o site na raiz.
export type Contexto = { dev: boolean; appUrl: string; siteUrl: string; css?: string; cssHref?: string };
export const href = (ctx: Contexto, slug: string) => (ctx.dev ? `/site/${slug || "inicio"}` : slug ? `/${slug}/` : "/");
