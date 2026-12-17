import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Plugin } from "vite";

// O site usa os mesmos tokens do app sem importar o index.css inteiro (que traria o Tailwind do app e as fontes dele):
// troca o marcador de src/site/site.css pelo trecho do index.css que vai de @custom-variant ao fim (tokens, tema, base e movimento).
export function siteTokens(): Plugin {
  return {
    name: "site-tokens",
    enforce: "pre",
    transform(code, id) {
      if (!id.split("?")[0].replace(/\\/g, "/").endsWith("src/site/site.css")) return;
      const indice = readFileSync(resolve(import.meta.dirname, "src/index.css"), "utf8");
      return code.replace("/*@tokens*/", indice.slice(indice.indexOf("@custom-variant")));
    },
  };
}

// Só em `serve`: atende /site/<página> com a mesma página do build (sem MSW nem app), para o teste visual e o e2e.
export function siteDev(): Plugin {
  return {
    name: "site-dev",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const m = /^\/site\/([a-z]*)\/?$/.exec((req.url ?? "").split("?")[0]);
        if (!m) return next();
        try {
          const { renderPagina, paginas } = await server.ssrLoadModule("/src/site/prerender.tsx");
          const pagina = paginas.find((p: { slug: string }) => p.slug === (m[1] === "inicio" ? "" : m[1]));
          if (!pagina) return next();
          const html = renderPagina(pagina, { dev: true, appUrl: "", siteUrl: "http://localhost", cssHref: "/src/site/site.css?direct" });
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          res.end(html);
        } catch (e) {
          next(e);
        }
      });
    },
  };
}
