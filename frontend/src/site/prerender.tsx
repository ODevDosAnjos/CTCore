import { renderToStaticMarkup } from "react-dom/server";
import { Layout } from "./Layout";
import type { Contexto } from "./contexto";
import { paginaNaoEncontrada, paginas, type Pagina } from "./paginas";

// Gera o HTML de uma página (usado pelo build e pelo servidor de desenvolvimento, que serve /site/<slug>).
export function renderPagina({ slug, chave, Componente }: Pagina, ctx: Contexto) {
  return (
    "<!doctype html>" +
    renderToStaticMarkup(
      <Layout chave={chave} slug={slug} ctx={ctx}>
        <Componente ctx={ctx} />
      </Layout>,
    )
  );
}

export { paginaNaoEncontrada, paginas };
