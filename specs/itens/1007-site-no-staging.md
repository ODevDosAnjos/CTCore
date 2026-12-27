# 1007 — Site no ar no staging: site em stg.ctcore.com.br e aplicativo em app.stg.ctcore.com.br

Origem: issue #1007 (decisão do dono de 19/12/2026), `docs/especificacao/22-site-diretorio-e-demo.md` (RN-SIT-06) e RNF-03. Branch: `item/1007-site-no-staging`.
Tempos: especificar 3 · construir 9 (2 rodadas) · verificar 31 (regressão 29; 2 rodadas) · entregar 4

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Preparar o código para o site da #168 ser publicado à parte do aplicativo, com a divisão da produção: no staging, site em `stg.ctcore.com.br` e aplicativo em `app.stg.ctcore.com.br`. Até o dono fazer a troca na hospedagem, o staging continua como está.

Fora do escopo: qualquer ação na Cloudflare, na Vercel ou no Render (parte do dono, depois do merge); publicar produção (#192), inclusive o destino do `/api` de produção, que hoje é fixo no `vercel.json`; o texto "ctcore.com.br/recibo/<código>" do PDF do recibo (texto da RN-COB-16, fixo no back-end, não é link de e-mail nem do site); mudança visual no site ou no app.

Telas que este item pode mudar: nenhuma no visual. Início, Preços e o cabeçalho do site mudam só o destino de "Criar minha academia".

## 2. Requisitos

- R1: a publicação tem duas configurações vindas do mesmo repositório, uma para o aplicativo (`dist`) e uma para o site (`dist-site`); a do site não manda caminhos para o `index.html` do app. (D1)
- R2: sem variável nova na hospedagem, a configuração publicada é a de hoje (mesmos rewrites e cabeçalho), então o merge não muda o que `stg.ctcore.com.br` mostra. (D1)
- R3: "Entrar" e "Criar minha academia" levam ao aplicativo de `VITE_APP_URL`; nenhum link do site de um ambiente aponta para o outro. (D2)
- R4: a publicação do site falha no build se `VITE_SITE_URL` ou `VITE_APP_URL` faltar, em vez de usar o endereço de produção. (D3)
- R5: no endereço do site, `/cadastro`, `/recibo/<código>` e os caminhos do aplicativo (inclusive `/api`) redirecionam para o mesmo caminho e parâmetros em `VITE_APP_URL`. (D4)
- R6: no endereço do site, o Início e as demais páginas abrem sem login e endereço inexistente mostra a 404 do site.
- R7: o aplicativo é sempre `noindex`; o site só é indexável quando a publicação declara isso. (D5)
- R8 (RNF-03): o site continua sem código da gestão nem do portal.
- R9: o README descreve os dois projetos, as variáveis de cada ambiente, a ordem da troca e como voltar atrás.

## 3. Critérios de aceite

- CA1 (R1): dado `CTCORE_PUBLICACAO=site` e as duas URLs, quando a configuração é carregada, então usa `npm run build:site` e `dist-site`, sem rewrite para `/index.html`.
- CA2 (R2): dado `CTCORE_PUBLICACAO` ausente, quando a configuração é carregada, então tem exatamente os dois rewrites de hoje (`/api/:path*` para a API e `/(.*)` para `/index.html`) e o `X-Robots-Tag: noindex`, sem redirects.
- CA3 (R3): dado o site renderizado com `https://stg.ctcore.com.br` e `https://app.stg.ctcore.com.br`, quando se olham os endereços de todas as páginas e da 404 (`href`, `content`), então nenhum é de `ctcore.com.br` nem de `app.ctcore.com.br`, e "Entrar" e "Criar minha academia" vão para `app.stg`; com os endereços de produção, nenhum contém `stg.`.
- CA4 (R4): dado `CTCORE_PUBLICACAO=site` sem uma das duas URLs, quando a configuração é carregada, então dá erro com o nome da variável.
- CA5 (R5): na configuração do site, `/cadastro`, `/recibo/ABC123`, `/alunos/1/editar`, `/portal/financeiro`, `/convite/xyz` e `/api/v1/public/receipts/ABC/pdf` redirecionam (temporário) para o mesmo caminho em `VITE_APP_URL`; a origem não declara query, que a Vercel repassa (ver Suposições).
- CA6 (R5): todo caminho de tela do app (`src/routes.ts` e os `path="..."` de `App.tsx`, fora `/` e `/dev/vitrine`) é coberto por um redirect; um caminho novo sem redirect reprova o teste.
- CA7 (R5, R6): `/`, `/funcionalidades`, `/precos`, `/contato`, `/termos`, `/privacidade`, `/recibo`, `/recibo/` e um endereço inexistente (`/nao-existe`) não casam com nenhum redirect; o build continua gerando `404.html`.
- CA8 (R7): a configuração do app e a do site sem `CTCORE_SITE_INDEXAVEL=true` respondem `X-Robots-Tag: noindex` em todo caminho; a do site com `CTCORE_SITE_INDEXAVEL=true` não responde.
- CA9 (R8): o teste de importações do site (CA1 da #168) e o orçamento de bytes do build continuam passando.
- CA10 (R9): o README, em "Ambientes", traz o passo a passo de R9, com o aplicativo funcionando em `app.stg` antes de `stg` virar o site, e `APP_BASE_URL` no Render para os links de e-mail e convites.

## 4. Plano técnico

- Dados: não muda.
- API: não muda. Os links de e-mail e convites já saem de `ctcore.app.base-url` (`APP_BASE_URL`, `application.yml`); no staging é só mudar a variável no Render.
- Interface: sem mudança visual. Em `frontend/src/site/Layout.tsx`, `Inicio.tsx` e `Precos.tsx`, `href="/cadastro"` passa a `` `${ctx.appUrl}/cadastro` `` (no `npm run dev`, `appUrl` é vazio e o link continua `/cadastro`). `recibo.inline.js` fica: `/recibo/<código>` é redirecionado.
- Segurança: não muda código. Conferido: os cookies `SESSION` (`SessionCookie`, sem `Domain`) e do CSRF (`CookieCsrfTokenRepository`, `SecurityConfig`) são do próprio host; `/api` continua repassado pela Vercel no domínio do app, então é a mesma origem; não há CORS nem lista de origens. Quem estava logado em `stg` entra de novo em `app.stg`.
- Arquivos:
  - a criar `frontend/vercel.ts` (`export const config`, objeto simples, sem o pacote `@vercel/config`), lendo `process.env`; apagar `frontend/vercel.json` (a Vercel aceita um dos dois). App: `rewrites` e `headers` de hoje. Site (`CTCORE_PUBLICACAO=site`): `framework: null`, `buildCommand: "npm run build:site"`, `outputDirectory: "dist-site"`, `redirects` com `permanent: false`, gerados de uma lista de primeiros trechos de caminho (`/p` e `/p/:path+`; `recibo` só `/recibo/:codigo+`), e o `noindex` conforme `CTCORE_SITE_INDEXAVEL`.
  - a criar `frontend/src/site/publicacao.test.ts`: CA1 a CA8 (configuração com `vi.stubEnv` e import novo a cada caso; links com `renderPagina` de `prerender.tsx`, sem gerar `dist-site`, que é do `site.test.ts`; casador de `:nome+` no próprio teste, sem dependência nova).
  - alterar `frontend/src/site/site.test.ts`: CA5/CA6 (o `href` de cadastro passa a `https://app.ctcore.com.br/cadastro`) e CA11 (lê a configuração de `vercel.ts`).
  - alterar `frontend/tsconfig.node.json` (incluir `vercel.ts`; ajustar também o `tsconfig.app.json` se o `typecheck` pedir pelo import do teste).
  - alterar `README.md` ("Ambientes" e a linha do staging em "Revisão e publicação semanal"), `frontend/README.md` (parágrafo do site), `frontend/.env.example` (`VITE_SITE_URL`, `VITE_APP_URL` vazios, comentados) e `docs/especificacao/22-site-diretorio-e-demo.md` (RN-SIT-06).
- Passo a passo que o README precisa ter (e que a entrega repete no comentário `Pendência para o dono:` da issue):
  1. Cloudflare: `app.stg` como CNAME para o destino que a Vercel mostrar, em "DNS only"; adicionar o domínio ao projeto atual do aplicativo. Se o Turnstile estiver ligado, incluir `app.stg.ctcore.com.br` nos domínios do widget.
  2. Render: `APP_BASE_URL=https://app.stg.ctcore.com.br`. Conferir em `app.stg`: login, uma gravação (CSRF) e o link de um e-mail.
  3. Vercel: projeto novo do site, mesmo repositório, Root Directory `frontend`, branch de produção `dev`; variáveis (Production e Preview) `CTCORE_PUBLICACAO=site`, `VITE_SITE_URL=https://stg.ctcore.com.br`, `VITE_APP_URL=https://app.stg.ctcore.com.br`; sem `CTCORE_SITE_INDEXAVEL`.
  4. No endereço `*.vercel.app` do projeto do site, antes de mover o domínio: Início abre sem login, `/cadastro?x=1` vai para `app.stg` com o `?x=1`, `/nao-existe` mostra a 404 e a resposta tem `X-Robots-Tag: noindex`.
  5. Só então passar `stg.ctcore.com.br` do projeto do app para o do site.
  - Voltar atrás: devolver `stg.ctcore.com.br` ao projeto do aplicativo (nenhum commit é preciso; os redirects são 307, o navegador não os guarda). `app.stg` e `APP_BASE_URL` podem ficar.
  - Produção (#192): mesmas variáveis com `ctcore.com.br` e `app.ctcore.com.br`, e `CTCORE_SITE_INDEXAVEL=true` só no projeto do site.
- Reuso: `renderPagina` e `paginas` (`src/site/prerender.tsx`, `paginas.ts`), `ctx.appUrl` e `VITE_SITE_URL`/`VITE_APP_URL` já lidos por `scripts/build-site.mjs`, `404.html` já gerado.
- Riscos: `vercel.ts` errado quebraria o staging no merge (CA2 prende a configuração do app igual à de hoje; o dono vê o deploy da Vercel); caminho novo do app sem redirect (CA6); a Vercel não entregar as variáveis ao `vercel.ts` (o passo 4 pega antes de mover o domínio).

## 5. Tarefas

<!-- Só as tarefas usam caixa de marcar neste arquivo: é por elas que o `maestro` sabe o que falta construir. -->

- [x] T1: levar "Criar minha academia" a `ctx.appUrl` em `Layout.tsx`, `Inicio.tsx` e `Precos.tsx`; criar `publicacao.test.ts` com o teste dos links por ambiente e ajustar o `href` em `site.test.ts` — cobre CA3, CA9 — prova: `cd frontend && npx vitest run src/site/publicacao.test.ts src/site/site.test.ts`
- [x] T2: trocar `vercel.json` por `vercel.ts` com as duas configurações; acrescentar os testes da configuração, ajustar o CA11 de `site.test.ts` e o `tsconfig` — cobre CA1, CA2, CA4, CA5, CA6, CA7, CA8 — prova: `cd frontend && npx vitest run src/site/publicacao.test.ts src/site/site.test.ts && npm run typecheck && npm run lint`
- [x] T3: README, `frontend/README.md`, `.env.example` e RN-SIT-06 — cobre CA10 — prova: conferir o README contra os passos do plano; `git grep -n "vercel.json" -- README.md frontend` sem referência ao arquivo removido

## 6. Decisões

- D1: um `vercel.ts` único que escolhe a configuração por `CTCORE_PUBLICACAO` (ausente = aplicativo). Motivo: os dois projetos usam a mesma pasta `frontend/`, o `vercel.json` não lê variáveis (os destinos dos redirects ficariam fixos) e o projeto atual não precisa mudar nada. Alternativas: segunda pasta raiz com outro `vercel.json` (endereços fixos e build saindo da pasta); gerar `.vercel/output` no build (mais código e interação incerta com o `vercel.json`).
- D2 (muda o comportamento): "Criar minha academia" vai direto ao aplicativo, sem passar pelo redirect do site. Motivo: a issue pede que o link leve ao aplicativo do ambiente e o teste consegue conferir. Alternativa: manter `/cadastro` relativo e depender do redirect.
- D3 (muda o comportamento): a publicação do site sem as duas URLs falha. Motivo: o padrão de `build-site.mjs` é produção, e um staging sem variável apontaria para lá em silêncio. O padrão continua para uso local e CI.
- D4 (muda o comportamento): só os caminhos conhecidos do aplicativo redirecionam, mais `/api` (links de recibo já enviados por e-mail); o resto é 404 do site. Redirect temporário (307), para dar para voltar atrás. Alternativa: redirecionar tudo que não é página (acabaria com a 404 pedida).
- D5 (muda o comportamento): o site só é indexável com `CTCORE_SITE_INDEXAVEL=true`; esquecer a variável deixa fora dos buscadores, nunca o contrário. O `robots.txt` continua permitindo o acesso, senão o buscador não lê o `noindex`. A RN-SIT-06 ganha: fora de produção, nem o site é indexado. Alternativa: deduzir pelo domínio (endereço fixo no código).
- Suposição: a Vercel entrega as variáveis do projeto ao `vercel.ts` no build (a documentação diz que ele é executado no build e pode usar `process.env` para definir rotas, mas não foi provado aqui). Se não entregar, o projeto do site publicaria o aplicativo: o passo 4 mostra antes da troca, e a saída é gerar a configuração no script de build.
- Suposição: os redirects da Vercel repassam a query string e a saída estática usa o `404.html`. A documentação lida não confirma a query; o passo 4 confere. Se não repassar, cada redirect precisa capturar a query (`has`).

## Construção

- T1 — arquivos: `frontend/src/site/{Layout,Inicio,Precos}.tsx`, `publicacao.test.ts` (novo), `site.test.ts` — prova: `npx vitest run src/site/publicacao.test.ts src/site/site.test.ts` → 34 testes passaram
- T2 — arquivos: `frontend/vercel.ts` (novo), `frontend/vercel.json` (apagado), `publicacao.test.ts`, `site.test.ts`, `tsconfig.node.json` — prova: mesmo comando → 34 passaram; `npm run typecheck` e `npm run lint` sem erro
- T3 — arquivos: `README.md`, `frontend/README.md`, `frontend/.env.example`, `docs/especificacao/22-site-diretorio-e-demo.md` — prova: README conferido contra os passos do plano; `git grep -n "vercel.json" -- README.md frontend` sem resultado
Testes do item: `npx vitest run src/site/publicacao.test.ts src/site/site.test.ts` → 34 passaram (inclui o build do site e o orçamento de bytes); `lint` e `typecheck` sem erro. E2e e visual não rodaram (são da verificação/CI).
Desvios: `Precos` passou a receber `ctx` (não recebia). Não foi provado na Vercel que o `vercel.ts` lê as variáveis no build (ver Suposições; passo 4 do README).

### Correção da rodada 1

Causa: `produto` (caminho de tela declarado por constante ficou sem redirect).

- `/configurar-duas-etapas` sem redirect (CA6) — arquivos: `frontend/vercel.ts`, `frontend/src/site/publicacao.test.ts` (o CA6 passa a ler os `path={...}` de `App.tsx` e reprova expressão não tratada) — prova: `npx vitest run src/site/publicacao.test.ts` → falhou sem a correção (`/configurar-duas-etapas`); com ela, `npx vitest run src/site/publicacao.test.ts src/site/site.test.ts` → 34 passaram; `npm run typecheck` e `npm run lint` sem erro.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 19/12/2026, estado b6f7c61144206b85915caf60fe908b285efd9e60

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `publicacao.test.ts` "CA1", dentro do `npm test` |
| CA2 | PASSOU | `publicacao.test.ts` "CA2, CA8" (igualdade exata); conferido contra o `vercel.json` removido no diff |
| CA3 | PASSOU | `publicacao.test.ts` "CA3", staging e produção |
| CA4 | PASSOU | `publicacao.test.ts` "CA4", as duas variáveis |
| CA5 | PASSOU | `publicacao.test.ts` "CA5" |
| CA6 | NÃO PASSOU | `/configurar-duas-etapas` (App.tsx, `path={TWO_FACTOR_REQUIRED_PATH}`) não tem redirect e o teste não o vê (só lê `path="..."` e `routes.ts`) |
| CA7 | PASSOU | `publicacao.test.ts` "CA7"; `404.html` gerado pelo build (`site.test.ts` verde) |
| CA8 | PASSOU | `publicacao.test.ts` "CA2, CA8" e "CA8" |
| CA9 | PASSOU | `site.test.ts` no `npm test`; `npm run build` com o orçamento de bytes |
| CA10 | PASSOU | README "Ambientes" e "Site e aplicativo" conferidos contra os passos do plano |

Comandos: `npm run lint && npm run typecheck && npm run build && npm test` → exit 0, 374 arquivos, 4358 testes (774 s); `npm run e2e:full -- site.spec` → 1 passou; `npm run test:visual:docker -- -g "site-" --workers=2` (sem atualizar referências) → 28 passaram (inicio, funcionalidades, precos, contato, termos, privacidade, recibo; 1440 e 390, claro e escuro). Back-end não tocado. A publicação na Vercel em si (leitura de `vercel.ts` e variáveis, repasse da query) não é conferível localmente: fica no passo 4 do README, como a especificação registra.

Achados:
- obrigatório, código, `frontend/vercel.ts` (`caminhosDoApp`) e `frontend/src/site/publicacao.test.ts` ("CA6") — esperado: todo caminho de tela do app redireciona no endereço do site (R5, CA6); observado: `/configurar-duas-etapas` cai na 404 do site; evidência: `TWO_FACTOR_REQUIRED_PATH = "/configurar-duas-etapas"` em `src/features/auth/RequireTwoFactor.tsx`, usado em `App.tsx` como `path={...}`, ausente da lista; corrigir: acrescentar `"configurar-duas-etapas"` à lista e fazer o teste cobrir os `path={CONSTANTE}` do `App.tsx` (ex.: importar a constante, ou reprovar `path={...}` não tratado), para o caminho novo por constante também reprovar.

### Rodada 2 — OK — 19/12/2026, estado 839d8954e33405bdc0564751a5428814dbaae01d

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA5, CA7, CA8, CA10 | PASSOU | mantidos da rodada 1; os testes de CA1 a CA5, CA7 e CA8 voltaram a passar no `npm test`; README sem mudança desde então |
| CA6 | PASSOU | `vercel.ts` tem `configurar-duas-etapas`; o teste lê também `path={...}` e reprova expressão não tratada; `npm test` verde |
| CA9 | PASSOU | `site.test.ts` no `npm test` e orçamento de bytes no `npm run build` |

Comandos: `npm run lint`, `npm run typecheck`, `npm run build`, `npm run e2e:full -- site.spec` (1 passou) → exit 0; `npm test` em duas metades (`--shard=1/2` e `--shard=2/2`) → 187 + 187 arquivos, 2555 + 1803 = 4358 testes, todos passaram; `npm run test:visual:docker -- -g "site-" --workers=2` (sem atualizar referências) → 28 passaram. Back-end não tocado.

Achado da rodada 1: corrigido.
Achados:
- sugestão, código, `frontend/vercel.ts` (lista `caminhosDoApp`) — falta um espaço em `"configurar-duas-etapas","confirmar-email"`.

## Entrega

O que muda: o site público (`stg.ctcore.com.br`) e o aplicativo (`app.stg.ctcore.com.br`) passam a ser publicados na Vercel a partir da `dev`, com `frontend/vercel.ts` no lugar de `vercel.json`. Todo caminho de tela do app redireciona para o endereço do site (R5, CA6), incluindo `/configurar-duas-etapas`, e a query é repassada. As variáveis `VITE_SITE_URL` e `VITE_APP_URL` entram no build do site (`frontend/.env.example`, `frontend/README.md`, README "Ambientes").

Verificação: rodada 2 OK (estado `839d8954e33405bdc0564751a5428814dbaae01d`). `lint`, `typecheck`, `build`, `npm test` (4358 testes, em duas metades), `npm run e2e:full -- site.spec` (1 passou) e `test:visual:docker -- -g "site-"` (28 passaram, sem atualizar referências).

Decisões: `Precos` passou a receber `ctx` (desvio registrado na construção). A publicação real na Vercel (leitura de `vercel.ts` e das variáveis no build, repasse da query) não é conferível localmente: fica para o deploy de staging, passo 4 do README.

Limitações: sem produção; nada aqui liga o domínio de produção (#192, dono).

Base: `origin/dev` não avançou desde a branch (`2f154c52`); sem merge de base nesta entrega.
