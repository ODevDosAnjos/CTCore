// Publicação na Vercel. Dois projetos usam esta pasta: o do aplicativo (sem CTCORE_PUBLICACAO) e o do site
// (CTCORE_PUBLICACAO=site, com VITE_SITE_URL e VITE_APP_URL). Ver "Ambientes" no README da raiz.

// Primeiro trecho de cada caminho do aplicativo: no endereço do site, redirecionam para ele.
// Caminho novo no App entra aqui (o teste src/site/publicacao.test.ts reprova o que faltar).
const caminhosDoApp = [
  "aceite-documentos", "administradores", "agenda", "alunos", "api", "aulas-experimentais", "avisos", "beneficios", "cadastro",
  "cobrancas", "comunicados", "configuracoes", "configurar-duas-etapas","confirmar-email", "conta", "contas-a-pagar", "convite", "dias-sem-aula", "entrar",
  "assistente", "esqueci-senha", "feriados-e-recessos", "graduacao", "novidades", "operacao", "pedidos", "planos", "plataforma",
  "portal", "professores", "redefinir-senha", "relatorios", "sem-acesso", "simulador", "todas-as-unidades", "turmas",
];

const noindex = [{ source: "/(.*)", headers: [{ key: "X-Robots-Tag", value: "noindex" }] }];

function obrigatoria(nome: string) {
  const valor = process.env[nome];
  if (!valor) throw new Error(`publicação do site: falta a variável ${nome}`);
  return valor.replace(/\/$/, "");
}

function site() {
  obrigatoria("VITE_SITE_URL");
  const app = obrigatoria("VITE_APP_URL");
  const para = (source: string) => ({ source, destination: `${app}${source}`, permanent: false });
  return {
    framework: null,
    buildCommand: "npm run build:site",
    outputDirectory: "dist-site",
    redirects: [
      ...caminhosDoApp.flatMap((c) => [para(`/${c}`), para(`/${c}/:path+`)]),
      para("/recibo/:codigo+"), // /recibo sozinho é a página "Conferir recibo" do site
      para("/aula/:unidade+"),
    ],
    headers: process.env.CTCORE_SITE_INDEXAVEL === "true" ? [] : noindex,
  };
}

function aplicativo() {
  return {
    // #1177: a API só conta o endereço do visitante quando sabe que a chamada passou por aqui. O valor fica só no painel.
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
      { source: "/api/:path*", destination: "https://ctcore.onrender.com/api/:path*" },
      { source: "/(.*)", destination: "/index.html" },
    ],
    headers: noindex,
  };
}

// Branch de item ou de infra não publica: o plano gratuito tem limite diário de publicações, dividido pelos dois
// projetos, e as prévias dos PRs o gastavam antes da `dev`. Branch fora desta lista continua publicando.
// A regra fica escrita aqui, e não dentro de site() e aplicativo(): lá a Vercel a ignorou (testado no PR 1128).
export const config = {
  git: { deploymentEnabled: { "item/**": false, "infra/**": false, "claude/**": false } },
  ...(process.env.CTCORE_PUBLICACAO === "site" ? site() : aplicativo()),
};
