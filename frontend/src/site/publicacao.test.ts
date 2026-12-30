import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PLATFORM_TERMS_PATH } from "../features/auth/RequirePlatformTerms";
import { TWO_FACTOR_REQUIRED_PATH } from "../features/auth/RequireTwoFactor";
import { ASSISTANT_PATH } from "../features/onboarding/useOnboarding";
import { routes } from "../routes";
import { paginaNaoEncontrada, paginas, renderPagina } from "./prerender";

const APP = "https://app.stg.ctcore.com.br";
const SITE = "https://stg.ctcore.com.br";
const NOINDEX = [{ source: "/(.*)", headers: [{ key: "X-Robots-Tag", value: "noindex" }] }];

const API = "https://api.ctcore.example";
const API_STAGING = "https://ctcore.onrender.com";

const SEM_PREVIA = { "item/**": false, "infra/**": false, "claude/**": false };

type Regra = { source: string; destination: string; permanent?: boolean };
type Config = {
  git?: { deploymentEnabled: Record<string, boolean> };
  framework?: null;
  buildCommand?: string;
  outputDirectory?: string;
  rewrites?: Regra[];
  redirects?: Regra[];
  routes?: unknown[];
  headers: unknown[];
};

async function configuracao(env: Record<string, string> = {}): Promise<Config> {
  for (const nome of ["CTCORE_PUBLICACAO", "CTCORE_SITE_INDEXAVEL", "VITE_SITE_URL", "VITE_APP_URL", "CTCORE_API_URL", "VERCEL_ENV", "VERCEL_GIT_COMMIT_REF"])
    vi.stubEnv(nome, env[nome] ?? "");
  vi.resetModules();
  return (await import("../../vercel")).config;
}
const destinoDaApi = async (env: Record<string, string>) => (await configuracao(env)).rewrites?.[0].destination;
const doSite = { CTCORE_PUBLICACAO: "site", VITE_SITE_URL: SITE, VITE_APP_URL: APP };

// Só a sintaxe que o vercel.ts usa: trecho fixo e ":nome+" no fim.
function redireciona(config: Config, caminho: string) {
  for (const r of config.redirects ?? []) {
    const m = new RegExp(`^${r.source.replace(/:\w+\+$/, "(.+)")}$`).exec(caminho);
    if (m) return r.destination.replace(/:\w+\+$/, m[1] ?? "");
  }
}

afterEach(() => vi.unstubAllEnvs());

describe("publicação (issue 1007)", () => {
  it.each([
    [SITE, APP],
    ["https://ctcore.com.br", "https://app.ctcore.com.br"],
  ])("CA3: os links do site em %s não apontam para outro ambiente", (siteUrl, appUrl) => {
    for (const pagina of [...paginas, paginaNaoEncontrada]) {
      const html = renderPagina(pagina, { dev: false, siteUrl, appUrl });
      const hosts = [...html.matchAll(/(?:href|content)="(https?:\/\/[^"]+)"/g)].map((m) => new URL(m[1]).host);
      expect(new Set(hosts), pagina.slug).toEqual(new Set([new URL(siteUrl).host, new URL(appUrl).host]));
      expect(html).toContain(`href="${appUrl}/entrar"`);
      expect(html).toContain(`href="${appUrl}/cadastro"`);
      expect(html).not.toContain('href="/cadastro"');
    }
  });

  it("CA1: a publicação do site usa o build do site, sem rewrite para o app", async () => {
    const c = await configuracao(doSite);
    expect(c).toMatchObject({ framework: null, buildCommand: "npm run build:site", outputDirectory: "dist-site" });
    expect(c.rewrites).toBeUndefined();
    expect(c.routes).toBeUndefined();
  });

  it("CA2, CA8: sem CTCORE_PUBLICACAO, o aplicativo fica como antes, é noindex e se identifica para a API (#1177)", async () => {
    expect(await configuracao({ CTCORE_SITE_INDEXAVEL: "true", CTCORE_API_URL: API })).toEqual({
      git: { deploymentEnabled: SEM_PREVIA },
      // O segredo vai pelo nome da variável: o valor nunca aparece no repositório nem no build.
      routes: [
        {
          src: "/api/(.*)",
          continue: true,
          transforms: [
            { type: "request.headers", op: "set", target: { key: "X-Front-Proxy-Secret" }, args: "$FRONT_PROXY_SECRET", env: ["FRONT_PROXY_SECRET"] },
          ],
        },
      ],
      rewrites: [
        { source: "/api/:path*", destination: `${API}/api/:path*` },
        { source: "/(.*)", destination: "/index.html" },
      ],
      headers: [...NOINDEX, { source: "/pagar/(.*)", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] }],
    });
  });

  it("issue 1290: a imagem do aplicativo serve /pagar/ sem referência e fora dos buscadores", () => {
    const bloco = /location \/pagar\/ \{([^}]*)\}/.exec(readFileSync(join(process.cwd(), "nginx.conf"), "utf8"))?.[1] ?? "";
    expect(bloco).toContain("try_files /index.html =404;");
    expect(bloco).toContain('add_header Referrer-Policy "no-referrer" always;');
    expect(bloco).toContain('add_header X-Robots-Tag "noindex" always;');
  });

  it.each([
    ["produção da main", { VERCEL_ENV: "production", VERCEL_GIT_COMMIT_REF: "main" }],
    ["prévia da main", { VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "main" }],
    ["produção de outra branch", { VERCEL_ENV: "production", VERCEL_GIT_COMMIT_REF: "epico/1170-correcoes" }],
    ["branch conhecida sem o ambiente", { VERCEL_GIT_COMMIT_REF: "epico/1170-correcoes" }],
    ["prévia de branch desconhecida", { VERCEL_ENV: "preview" }],
    ["nada definido", {}],
  ])("#1195 CA1: %s sem CTCORE_API_URL falha com o nome da variável", async (_, env: Record<string, string>) => {
    await expect(configuracao(env)).rejects.toThrow("CTCORE_API_URL");
    expect(await destinoDaApi({ ...env, CTCORE_API_URL: `${API}/` })).toBe(`${API}/api/:path*`);
  });

  it.each([
    ["produção da dev", { VERCEL_ENV: "production", VERCEL_GIT_COMMIT_REF: "dev" }],
    ["prévia da dev", { VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "dev" }],
    ["prévia do épico", { VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "epico/1170-correcoes" }],
  ])("#1195 CA2: %s sem CTCORE_API_URL continua no staging; com ela, vale a variável", async (_, env: Record<string, string>) => {
    expect(await destinoDaApi(env)).toBe(`${API_STAGING}/api/:path*`);
    expect(await destinoDaApi({ ...env, CTCORE_API_URL: API })).toBe(`${API}/api/:path*`);
  });

  it.each(["http://api.ctcore.example", "api.ctcore.example", `${API}/api`])("#1195: CTCORE_API_URL=%s é recusada, também na dev", async (valor) => {
    await expect(configuracao({ CTCORE_API_URL: valor, VERCEL_GIT_COMMIT_REF: "dev" })).rejects.toThrow("CTCORE_API_URL");
  });

  it.each(["VITE_SITE_URL", "VITE_APP_URL"])("CA4: site sem %s falha com o nome da variável", async (nome) => {
    await expect(configuracao({ ...doSite, [nome]: "" })).rejects.toThrow(nome);
  });

  it("CA5: os caminhos do app redirecionam, temporário, para o mesmo caminho no app", async () => {
    const c = await configuracao(doSite);
    for (const p of ["/cadastro", "/recibo/ABC123", "/alunos/1/editar", "/portal/financeiro", "/convite/xyz", "/pagar/abc123", "/api/v1/public/receipts/ABC/pdf"])
      expect(redireciona(c, p), p).toBe(APP + p);
    expect(c.redirects!.every((r) => r.permanent === false && !r.source.includes("?"))).toBe(true);
  });

  it("CA6: todo caminho de tela do app tem redirect", async () => {
    const c = await configuracao(doSite);
    const app = readFileSync(join(process.cwd(), "src/App.tsx"), "utf8");
    const doApp = [...app.matchAll(/path="(\/[^"]*)"/g)].map((m) => m[1]);
    expect(doApp).toContain("/entrar");
    // path={...}: P("id") e r.path vêm de routes.ts; constante nova precisa entrar aqui, senão reprova.
    const constantes: Record<string, string> = { ASSISTANT_PATH, PLATFORM_TERMS_PATH, TWO_FACTOR_REQUIRED_PATH };
    for (const [, expressao] of app.matchAll(/path=\{([^}]+)\}/g)) {
      if (/^(P\("\w+"\)|r\.path)$/.test(expressao)) continue;
      expect(constantes[expressao], `path={${expressao}}`).toBeDefined();
      doApp.push(constantes[expressao]);
    }
    for (const rota of [...routes.map((r) => r.path), ...doApp]) {
      if (rota === "/" || rota === "/dev/vitrine") continue;
      const caminho = rota.replace(/:\w+/g, "x");
      expect(redireciona(c, caminho), rota).toBe(APP + caminho);
    }
  });

  it("CA7: as páginas do site e endereço inexistente não redirecionam", async () => {
    const c = await configuracao(doSite);
    for (const p of [...paginas.map((x) => `/${x.slug}`), "/recibo/", "/nao-existe"]) expect(redireciona(c, p), p).toBeUndefined();
  });

  it("CA8: o site só é indexável com CTCORE_SITE_INDEXAVEL=true", async () => {
    expect((await configuracao(doSite)).headers).toEqual(NOINDEX);
    expect((await configuracao({ ...doSite, CTCORE_SITE_INDEXAVEL: "true" })).headers).toEqual([]);
  });

  it.each([
    ["site", doSite],
    ["aplicativo", { CTCORE_API_URL: API }],
  ])("%s: as branches dos agentes não publicam e a dev não é desligada", async (_, env) => {
    const regras = (await configuracao(env)).git?.deploymentEnabled;
    expect(regras).toEqual(SEM_PREVIA);
  });
});
