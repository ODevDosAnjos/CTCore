// Gera o site pré-renderizado em dist-site/ (RN-SIT-05): CSS pelo Vite, HTML pelas mesmas páginas React renderizadas no build.
// Uso (de dentro de frontend/): npm run build:site. VITE_SITE_URL e VITE_APP_URL definem os endereços (D8).
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { build, createServer } from "vite";
import { siteTokens } from "../vite.site.ts";
import { conferir } from "./conferir-site.mjs";

const raiz = fileURLToPath(new URL("..", import.meta.url));
const saida = join(raiz, "dist-site");
const siteUrl = (process.env.VITE_SITE_URL || "https://ctcore.com.br").replace(/\/$/, "");
const appUrl = (process.env.VITE_APP_URL || "https://app.ctcore.com.br").replace(/\/$/, "");

await build({
  configFile: false,
  root: join(raiz, "src/site"),
  logLevel: "warn",
  plugins: [siteTokens(), tailwindcss()],
  build: { outDir: saida, emptyOutDir: true, rollupOptions: { input: join(raiz, "src/site/site.html") } },
});
const modelo = await readFile(join(saida, "site.html"), "utf8");
const cssArquivo = /href="\/(assets\/[^"]+\.css)"/.exec(modelo)?.[1];
if (!cssArquivo) throw new Error("build do site: CSS não encontrado em site.html");
const css = await readFile(join(saida, cssArquivo), "utf8");
await rm(join(saida, "site.html"));
await rm(join(saida, cssArquivo)); // vai inline no HTML (CSS crítico)

const servidor = await createServer({ configFile: false, root: raiz, logLevel: "warn", appType: "custom", server: { middlewareMode: true }, optimizeDeps: { noDiscovery: true, include: [] } });
try {
  const { renderPagina, paginas, paginaNaoEncontrada } = await servidor.ssrLoadModule("/src/site/prerender.tsx");
  const ctx = { dev: false, appUrl, siteUrl, css };
  for (const p of paginas) {
    const arquivo = join(saida, p.slug, "index.html");
    await mkdir(dirname(arquivo), { recursive: true });
    await writeFile(arquivo, renderPagina(p, ctx));
  }
  await writeFile(join(saida, "404.html"), renderPagina(paginaNaoEncontrada, ctx));
  const urls = paginas.map((p) => `  <url><loc>${siteUrl}${p.slug ? `/${p.slug}/` : "/"}</loc></url>`).join("\n");
  await writeFile(join(saida, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
  await writeFile(join(saida, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`);
  await copyFile(join(raiz, "public-site/og.png"), join(saida, "og.png"));
} finally {
  await servidor.close();
}
await conferir(saida);
