# 1146 — Site público mostra preço fixo da assinatura em vez do preço vigente (RF-PNL-06)

Origem: issue #1146. Branch: `item/1146-preco-vigente-no-site`.
Tempos: especificar 4 · construir 10 · verificar 10 (regressão 6) · entregar —

## 1. Objetivo

A página Preços do site mostra o preço em vigor na tabela de preços da plataforma, e nunca um valor escrito à mão.

Fora do escopo: anunciar o preço programado; mudar o cadastro, o painel, a tabela de preços, a especificação da assinatura (`16`) ou o valor de lançamento da migração.

## 2. Requisitos

- R1 (RN-SIT-03, RF-PNL-06): a base e a vaga mostradas são as em vigor no dia, no fuso de Brasília. O preço programado só aparece a partir da data de início, sem publicar o site de novo.
- R2: sem resposta válida do servidor, a página não mostra número nenhum; diz que não conseguiu carregar, oferece "Tentar de novo" e o e-mail do suporte.
- R3: a descrição para buscadores e a prévia no WhatsApp não trazem valor.

## 3. Critérios de aceite

- CA1 (R1): `GET /api/v1/public/prices` responde sem sessão, com CORS liberado e sem cache, só com `baseCents` e `seatCents`; às 23:59:59 da véspera (Brasília) traz o preço antigo e à meia-noite o novo.
- CA2 (R1): a página mostra o que a rota devolver, inclusive vaga zero.
- CA3 (R2): rede fora, erro, corpo inválido ou 10 s sem resposta levam à falha, sem número; a resposta que chega depois ainda substitui; "Tentar de novo" recupera.
- CA4 (R3): nenhuma página gerada, nem as metas, traz `R$` seguido de número.

## 4. Plano técnico

- Dados: nenhuma migração nem seed.
- Servidor: `PublicPricesController` (pacote `subscription`, usa `Prices.at(hoje)`), liberado em `SecurityConfig` e descrito no OpenAPI (`PublicPrices`).
- Site: `Precos.tsx` sai com os cartões sem valor; `precos.inline.js` busca o preço e mostra um de três estados (carregando, pronto, falha); `<noscript>` aponta o suporte. Valores saem de `textos.pt-BR.json`.
- MSW: `publicPrices()` em `platformPrices.ts` e a rota em `handlers.ts`, para acompanhar o contrato (o site não usa MSW).
- Visual: `precoDoSite` em `casos.ts` simula a rota no navegador; caso novo `site-precos-falha`.
- Sem limite de requisições, como `/public/documents` e `/public/signup/options`: é a leitura de uma linha.

Telas que este item pode mudar: `site-precos` (e o caso novo `site-precos-falha`, da mesma tela).

## 5. Tarefas

- [x] T1: especificação (RN-SIT-03)
- [x] T2: rota pública, contrato e ITs — CA1
- [x] T3: MSW e teste do simulado
- [x] T4: página, script, textos e testes do site — CA2, CA3, CA4
- [x] T5: e2e, casos visuais e `frontend/README.md`

## 6. Decisões

Aprovadas pelo usuário antes da construção (as recomendadas no plano):

- D1: sem resposta do servidor, nunca mostrar número: "Preço indisponível no momento", "Tentar de novo" e e-mail do suporte. Descartado: manter R$ 150/50 como reserva (ficaria errado depois do reajuste).
- D2: descrição para Google e WhatsApp sem valor (essas leituras não rodam JavaScript e ficam em cache).
- D3: não anunciar o preço futuro; a issue pede o vigente e o programado pode ser cancelado.
- D4: rota pública nova, só com os dois valores vigentes, em vez de ampliar `signup/options`; o CORS fica só nela.
- D5: 10 s até mostrar a falha, sem cancelar o pedido.
- D6: começar sem esperar a #151 e a #817 (itens `sozinho` em andamento).

Da construção:

- D7: o IT da virada fica em `subscription/PublicPricesIT`, não em `PlatformPricesIT` como o plano dizia: o relógio de teste do `AuthBase` ignora o fuso (`withZone` devolve ele mesmo), e ali "hoje" seria a data UTC.

## 7. Prova

Antes da mudança (testes novos contra o código antigo):

- `npx vitest run src/site/Precos.test.tsx src/site/site.test.ts` → 16 falhas, entre elas todas as de "falha sem número" e o CA7 invertido.
- ITs → a rota respondia 401. O teste da virada também falhou com o relógio do `AuthBase` já com a rota pronta (motivo da D7).

Depois, rodada final:

- `verify` com todos os testes rápidos (382, sem falha, inclusive `OpenApiContractTest` e `ContractRoutesTest`); JaCoCo de `PublicPricesController`: 100% das linhas. ITs `PublicPricesIT` (1), `PublicRoutesIT` (2) e `PlatformPricesIT` (5) → passaram.
- `npm run lint`, `npm run typecheck`, `npm run build`, `npm run test:estrutura` (1076) → passaram.
- Vitest: `src/site`, `platformPrices.msw`, `msw.test`, `visual/casos.test`, `design-readme` (401) e `PlatformPricesPage` com o simulado (9) → passaram.
- `npm run e2e:full -- site.spec.ts` → 2 passaram.
- Visual: `--update-snapshots -g "site-precos-falha "` gerou as 4 imagens novas (abertas e conferidas: sem número). Depois, `-g "site-precos"` sem atualizar: `site-precos` 1440/390, claro/escuro → passaram sem regerar; `site-precos-falha` idem → passaram.
- HTML de `dist-site/`: nenhuma página com `R$` seguido de número.
- Política de segurança de conteúdo: o site não tem nenhuma (nem cabeçalho no `vercel.ts`, nem `meta`), então o script embutido e a chamada ao domínio do app não são barrados.
- Servidor de verdade (PostgreSQL descartável, API em `localhost:18146`, site construído servido em `localhost:18148`, Chromium a 390 px): `Access-Control-Allow-Origin: *` e `no-store`; mostrou 150/50; com preço programado para dali a 40 dias continuou 150/50; passada a data de início mostrou 200/60 sem gerar o site de novo; com a API parada, falha sem número; nenhum erro no console enquanto a API estava no ar. A grade muda 2 px de altura entre o preço e a falha. Contêineres da prova removidos; imagem do Playwright baixada para o visual, removida.

Fica para o CI: `verify` completo, `test:cov`, `e2e` inteiro, suíte visual inteira e fumaça.

Desvio: por um erro de comando, a suíte inteira do Vitest começou a rodar local (AGENTS, "Quem roda o quê") e foi interrompida depois de cerca de 3 minutos; o resultado não conta como prova.

Arquivos contáveis (código, testes e i18n): 15.
