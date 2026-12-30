# Site e aplicativo

O site e o aplicativo saem do mesmo repositório (Root Directory `frontend`) em dois projetos da Vercel; `frontend/vercel.ts` escolhe a configuração. As branches `item/`, `infra/` e `claude/` não publicam (`git.deploymentEnabled`, no mesmo arquivo): as prévias dos PRs gastavam o limite diário do plano gratuito e a `dev` deixava de publicar.

| Projeto | Variáveis | Staging | Produção (#192) |
| --- | --- | --- | --- |
| Aplicativo (`dist`; sempre `noindex`) | `CTCORE_API_URL`: endereço `https` da API, sem caminho (na produção, o build falha sem ela; a `dev` e as prévias usam a API do staging); `FRONT_PROXY_SECRET` ([Endereço de quem acessa](ambientes.md#endereço-de-quem-acessa)) | `app.stg.ctcore.com.br` | `app.ctcore.com.br` |
| Site (`dist-site`) | `CTCORE_PUBLICACAO=site`, `VITE_SITE_URL`, `VITE_APP_URL` (sem as duas URLs o build falha); `CTCORE_SITE_INDEXAVEL` | `stg.ctcore.com.br`; `VITE_SITE_URL=https://stg.ctcore.com.br`, `VITE_APP_URL=https://app.stg.ctcore.com.br`; sem `CTCORE_SITE_INDEXAVEL` | `ctcore.com.br`; `VITE_SITE_URL=https://ctcore.com.br`, `VITE_APP_URL=https://app.ctcore.com.br`; `CTCORE_SITE_INDEXAVEL=true`, só no projeto do site |

No endereço do site, `/cadastro`, `/recibo/<código>`, `/pagar/<código>`, `/api` e os demais caminhos do aplicativo redirecionam (307) para `VITE_APP_URL`; o resto é a 404 do site.

## Troca no staging

Nesta ordem (o aplicativo funciona em `app.stg` antes de `stg` virar o site):

1. **Cloudflare:** criar `app.stg` como CNAME para o destino que a Vercel mostrar, em "DNS only", e adicionar o domínio ao projeto atual do aplicativo. Com o Turnstile ligado, incluir `app.stg.ctcore.com.br` nos domínios do widget.
2. **Render:** `APP_BASE_URL=https://app.stg.ctcore.com.br` (links de e-mail e convites). Conferir em `app.stg`: login, uma gravação (CSRF) e o link de um e-mail. Quem estava logado em `stg` entra de novo.
3. **Vercel:** projeto novo para o site, mesmo repositório, Root Directory `frontend`, branch de produção `dev`, com as variáveis da tabela em Production e Preview.
4. **Conferir no `*.vercel.app` do projeto do site, antes de mover o domínio:** o Início abre sem login, `/cadastro?x=1` vai para `app.stg` com o `?x=1`, `/nao-existe` mostra a 404 e a resposta tem `X-Robots-Tag: noindex`.
5. Só então passar `stg.ctcore.com.br` do projeto do aplicativo para o do site.

Voltar atrás: devolver `stg.ctcore.com.br` ao projeto do aplicativo. Não precisa de commit (o navegador não guarda redirect 307); `app.stg` e `APP_BASE_URL` podem ficar.
