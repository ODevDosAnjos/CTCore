import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import axe from "axe-core";
import { ESLint } from "eslint";
import { paginas } from "./paginas";
import textos from "./textos.pt-BR.json";

const raiz = process.cwd();
const dist = join(raiz, "dist-site");
const pasta = join(raiz, "src/site");
const ler = (...p: string[]) => readFileSync(join(dist, ...p), "utf8");
const slugs = paginas.map((p) => p.slug);
const caminho = (slug: string) => (slug ? join(slug, "index.html") : "index.html");
const texto = (html: string) => html.replace(/<(script|style)[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const parte = (html: string, tag: string) => new RegExp(`<${tag}[\\s>][\\s\\S]*?</${tag}>`).exec(html)?.[0] ?? "";

beforeAll(() => {
  // gera o site de verdade (CSS pelo Vite, HTML pelas páginas) e o orçamento de bytes (CA2, CA3) roda no fim do build
  execFileSync(process.execPath, ["scripts/build-site.mjs"], { cwd: raiz, stdio: "pipe" });
}, 120000);

describe("site: regras (RNF-03, RN-SIT)", () => {
  it("CA1: o código do site só importa react, react-dom/server e arquivos do próprio site", () => {
    const vistos = new Set<string>();
    const permitidos = new Set(["react", "react-dom/server", "react/jsx-runtime"]);
    const visitar = (arquivo: string) => {
      if (vistos.has(arquivo)) return;
      vistos.add(arquivo);
      for (const m of readFileSync(arquivo, "utf8").matchAll(/(?:from|import)\s+["']([^"']+)["']/g)) {
        const spec = m[1].replace(/\?raw$/, "");
        if (spec.startsWith(".")) {
          const alvo = resolve(dirname(arquivo), spec);
          expect(alvo.startsWith(pasta)).toBe(true);
          const real = [alvo, `${alvo}.ts`, `${alvo}.tsx`].find((f) => existsSync(f) && /\.(tsx?|js|json)$/.test(f));
          if (real && /\.tsx?$/.test(real)) visitar(real);
        } else expect(permitidos.has(spec), `${arquivo}: ${spec}`).toBe(true);
      }
    };
    for (const f of readdirSync(pasta)) if (/\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f)) visitar(join(pasta, f));
    expect([...vistos].length).toBeGreaterThan(8);
  });

  it("CA4: o mapa tem exatamente as sete páginas, sem rota por organização", () => {
    expect(slugs).toEqual(["", "funcionalidades", "precos", "contato", "termos", "privacidade", "recibo"]);
    expect(slugs.every((s) => /^[a-z]*$/.test(s))).toBe(true);
  });

  it("CA5: o build gera as páginas e a 404", () => {
    for (const s of slugs) expect(existsSync(join(dist, caminho(s)))).toBe(true);
    expect(existsSync(join(dist, "404.html"))).toBe(true);
  });

  it("CA5/CA6: cabeçalho e rodapé iguais em todas as páginas, sem Academias nem Demonstração", () => {
    const [cab, rod] = [parte(ler("index.html"), "header"), parte(ler("index.html"), "footer")];
    for (const s of slugs) {
      expect(parte(ler(caminho(s)), "header")).toBe(cab);
      expect(parte(ler(caminho(s)), "footer")).toBe(rod);
    }
    const nav = texto(cab + rod);
    for (const x of ["Funcionalidades", "Preços", "Entrar", "Criar minha academia", "Conferir recibo", "Contato", "Termos de uso", "Política de privacidade"]) expect(nav).toContain(x);
    expect(nav).not.toMatch(/Academias|Demonstração|WhatsApp/);
    expect(cab).toContain('href="https://app.ctcore.com.br/cadastro"');
    expect(cab).toContain('href="https://app.ctcore.com.br/entrar"');
  });

  it("CA7: Preços busca o valor no app e não fala de reembolso; só os Termos falam", () => {
    const precos = texto(ler("precos", "index.html"));
    expect(ler("precos", "index.html")).toContain('data-precos="https://app.ctcore.com.br/api/v1/public/prices"');
    // #1146 (RN-SIT-03): nenhuma página, nem as metas, traz valor escrito
    for (const s of [...slugs.map(caminho), "404.html"]) expect(ler(s), s).not.toMatch(/R\$\s*\d/);
    expect(precos).toContain("Assinatura");
    expect(precos).not.toContain("Vaga de Administrador");
    expect(precos).toContain("Tudo incluído");
    expect(precos).not.toMatch(/cupo/i); // #1199: o cadastro aceita cupom (RN-CAD-08)
    for (const s of slugs.filter((x) => x !== "termos")) expect(texto(ler(caminho(s))), s).not.toMatch(/reembols|7 dias/i);
  });

  it("RN-MOD-08: nenhuma página nem descrição destaca uma modalidade", () => {
    for (const s of [...slugs.map(caminho), "404.html"]) expect(ler(s), s).not.toMatch(/Jiu-?Jitsu|Muay Thai/i);
  });

  it("CA8: os Termos trazem o reembolso de 7 dias (RN-ASS-11)", () => {
    const termos = texto(ler("termos", "index.html"));
    expect(termos).toContain("Reembolso integral se pedido em até 7 dias do primeiro pagamento, uma vez por CNPJ ou CPF");
  });

  it("CA9: sem texto literal em JSX (regra do eslint) e os textos vêm do JSON", async () => {
    const resultado = await new ESLint().lintFiles(["src/site"]);
    expect(resultado.flatMap((r) => r.messages.map((m) => `${r.filePath}:${m.line} ${m.message}`))).toEqual([]);
    expect(Object.keys(textos)).toContain("precos");
  }, 60000);

  it("CA10: metadados, imagem 1200x630, sitemap e robots", () => {
    for (const s of [...slugs.map(caminho), "404.html"]) {
      const html = ler(s);
      expect(html, s).toContain('<html lang="pt-BR">');
      expect(html).toMatch(/<title>[^<]+<\/title>/);
      const desc = /<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? "";
      expect(desc.length, s).toBeGreaterThanOrEqual(50);
      expect(desc.length, s).toBeLessThanOrEqual(160);
      expect(html).toMatch(/<link rel="canonical" href="https:\/\/[^"]+"/);
      expect(html).toContain('property="og:title"');
      expect(html).toContain('property="og:description"');
      expect(html).toMatch(/property="og:image" content="https:\/\/[^"]+\/og\.png"/);
      expect(html).toContain('name="twitter:card"');
      expect(html).not.toContain("noindex");
    }
    const png = readFileSync(join(dist, "og.png"));
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    const mapa = ler("sitemap.xml");
    expect(mapa.match(/<loc>/g)).toHaveLength(7);
    for (const s of slugs) expect(mapa).toContain(`<loc>https://ctcore.com.br${s ? `/${s}/` : "/"}</loc>`);
    expect(ler("robots.txt")).toBe("User-agent: *\nAllow: /\n\nSitemap: https://ctcore.com.br/sitemap.xml\n");
  });

  it("CA11: o app é noindex (index.html, nginx e Vercel) e o site não", async () => {
    expect(readFileSync(join(raiz, "index.html"), "utf8")).toContain('<meta name="robots" content="noindex"');
    const nginx = readFileSync(join(raiz, "nginx.conf"), "utf8");
    expect(nginx.match(/add_header X-Robots-Tag "noindex" always;/g)!.length).toBeGreaterThanOrEqual(3); // server e os dois location com outros cabeçalhos
    vi.stubEnv("CTCORE_API_URL", "https://api.exemplo.example"); // #1195: sem ela a publicação falha
    const { config } = await import("../../vercel");
    vi.unstubAllEnvs();
    expect(config.headers).toEqual([
      { source: "/(.*)", headers: [{ key: "X-Robots-Tag", value: "noindex" }] },
      { source: "/pagar/(.*)", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] }, // issue 1290
    ]);
  });

  it("CA14: a 404 tem o mesmo cabeçalho, uma mensagem e o link para o Início", () => {
    const html = ler("404.html");
    expect(parte(html, "header")).toBe(parte(ler("index.html"), "header"));
    expect(texto(html)).toContain("Página não encontrada");
    expect(html).toMatch(/<a [^>]*href="\/"[^>]*>Voltar ao início<\/a>/);
  });
});

describe("site: acessibilidade (CA13)", () => {
  it.each(slugs.flatMap((s) => [[s, false], [s, true]] as const))("página %j sem violações no axe (escuro: %s)", async (slug, escuro) => {
    const html = ler(caminho(slug));
    document.documentElement.innerHTML = html.slice(html.indexOf("<head>") + 6, html.indexOf("</html>"));
    document.documentElement.lang = "pt-BR";
    document.documentElement.classList.toggle("dark", escuro);
    window.innerWidth = 360;
    const r = await axe.run(document.documentElement, { rules: { "color-contrast": { enabled: false } } });
    expect(r.violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
  });
});
