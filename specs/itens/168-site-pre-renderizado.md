# 168 — Site da plataforma pré-renderizado

Origem: issue #168 (Sprint 20 · Site, diretório e demonstração), `docs/especificacao/22-site-diretorio-e-demo.md` (RN-SIT-01 a 06) e RNF-03. Branch: `item/168-site-pre-renderizado`.
Tempos: especificar 3 · construir 12 · verificar 21 (regressão 18, 1 rodada) · entregar 4

## 1. Objetivo

Entregar o site público da plataforma como páginas HTML pré-renderizadas, sem código da gestão nem do portal: Início, Funcionalidades, Preços, Contato, Termos de uso, Política de privacidade e Conferir recibo (formulário do código). Serve ao dono de academia que chega por buscador ou WhatsApp e quer entender e contratar o ctcore. Garante também que `app.` (login, gestão e portal) não seja indexado.

Fora do escopo: Academias (diretório, #169) e Demonstração (#170), que ainda não existem e por isso não aparecem no site (RNF-57); a tela de resultado `/recibo/{codigo}` (já é a `PublicReceiptPage` do app); o formulário de cadastro (já existe em `/cadastro`); métricas sem cookies (#181, RN-SIT-07); a divisão real de domínios e a publicação do site (infra, #192 e conexões); texto jurídico definitivo (o repositório guarda o texto atual e a equipe edita depois).

## 2. Requisitos

- R1 (RNF-03): o site não importa nem carrega código da gestão nem do portal (`features/*`, `App`, `routes`, API, MSW, react-query, roteador) e a primeira parte carrega em até 2,5 s no celular. (D1, D7)
- R2 (RN-SIT-01): só existe o site da plataforma; nenhuma página, rota ou configuração é de uma organização.
- R3 (RN-SIT-02): o site tem as páginas Início, Funcionalidades, Preços, Contato (com o canal de privacidade), Termos de uso, Política de privacidade e Conferir recibo, ligadas por cabeçalho e rodapé; Cadastro leva a `/cadastro`; Academias e Demonstração só entram nos menus quando os itens #169 e #170 criarem as páginas. (D2)
- R4 (RN-SIT-03): Preços mostra os valores abertos (base e vaga de Administrador), o que está incluído e o botão "Ver a demonstração" quando a demonstração existir; nenhuma página fora dos Termos de uso fala do reembolso de 7 dias. (D3, D4)
- R5 (RN-SIT-04): conteúdo fixo mantido no repositório, com textos num arquivo próprio separado do layout.
- R6 (RN-SIT-05): cada página é gerada em HTML pronto no build, com `title`, `description`, `canonical`, Open Graph e Twitter Card (imagem incluída), `lang="pt-BR"`, `sitemap.xml` e `robots.txt`.
- R7 (RN-SIT-06): o app (`index.html`, nginx e Vercel do front) responde com `noindex` e não entra em buscadores; o site é indexável.
- R8: Conferir recibo tem um campo de código que leva a `/recibo/<código>`; código vazio ou fora do formato mostra erro na própria página. (D5)
- R9: telas funcionam a partir de 360 px, passam no axe nos dois temas, seguem os tokens (`docs/design/README.md`) e não têm texto literal no código; uma página de erro 404 pré-renderizada existe. (D6)

## 3. Critérios de aceite

- CA1 (R1): dado o código de `src/site/**`, quando um teste varre os imports transitivos, então nenhum chega a `src/features`, `src/App`, `src/routes`, `src/lib/api`, `src/mocks`, `react-router` ou `@tanstack/react-query`.
- CA2 (R1): dado o build do site, quando o script de conferência roda, então o JavaScript de `dist-site` soma até 10 kB gzip (faixa aceitável até 30 kB; plano B: acima disso, investigar o que entrou e abrir issue técnica) e o CSS até 40 kB gzip (faixa até 60 kB).
- CA3 (R1): dado o HTML de cada página pré-renderizada, quando medido, então o HTML mais o CSS crítico somam até 100 kB e há `<link rel="preload">` ou fonte `font-display: swap` (a prova do tempo de 2,5 s é a soma de bytes, não um cronômetro; ver D7).
- CA4 (R2): dado o conteúdo e as rotas do site, quando um teste procura por organização, unidade ou slug de academia, então não há nenhuma rota dinâmica por organização; o mapa de páginas tem exatamente as sete páginas de R3 (mais 404).
- CA5 (R3): dado o build, quando listo `dist-site`, então existem `index.html`, `funcionalidades/`, `precos/`, `contato/`, `termos/`, `privacidade/`, `recibo/` e `404.html`; cada página tem o mesmo cabeçalho (Funcionalidades, Preços, Entrar, "Criar minha academia") e rodapé com os links do canvas, sem "Academias" nem "Demonstração".
- CA6 (R3): dado o cabeçalho, quando clico "Criar minha academia", então vai para `/cadastro`; "Entrar" vai para a URL do app (`/entrar` no host do app).
- CA7 (R4): dado Preços, quando leio, então aparecem R$ 150,00 (base: organização, todas as unidades e o Coordenador) e R$ 50,00 por vaga de Administrador, a lista do que está incluído, e os textos não contêm "reembols" nem "7 dias".
- CA8 (R4): dado Termos de uso, quando leio, então o reembolso integral em até 7 dias do primeiro pagamento, uma vez por CNPJ ou CPF, está lá (RN-ASS-11).
- CA9 (R5): dado `src/site`, quando um teste lê os componentes de página, então não há texto literal em JSX (a regra do eslint passa) e todo texto vem de `src/site/textos.pt-BR.json`.
- CA10 (R6): dado cada HTML gerado, quando um teste o lê, então tem `<title>`, `meta description` (50 a 160 caracteres), `link rel=canonical`, `og:title`, `og:description`, `og:image` com URL absoluta e `twitter:card`; `og.png` existe com 1200x630; `sitemap.xml` lista as sete páginas; `robots.txt` permite tudo e aponta o sitemap.
- CA11 (R7): dado `frontend/index.html`, `frontend/nginx.conf` e `frontend/vercel.json`, quando um teste os lê, então há `<meta name="robots" content="noindex">` e o cabeçalho `X-Robots-Tag: noindex` nas duas configurações; e o HTML do site não tem `noindex`.
- CA12 (R8): dado Conferir recibo, quando digito `7KQ2-M9XD` e envio, então o navegador vai para `/recibo/7KQ2-M9XD`; com o campo vazio, aparece "Informe o código do recibo" e não navega.
- CA13 (R9): dado cada página em 360 px e 1280 px, nos dois temas, quando o axe roda, então zero violações e sem rolagem horizontal.
- CA14 (R9): dado um endereço inexistente, quando o servidor devolve `404.html`, então a página tem o mesmo cabeçalho, uma mensagem e o link para o Início.
- CA15 (R1, R9): dado o teste visual, quando roda `npm run test:visual:docker -- -g "site-"`, então as referências das sete páginas (e as de celular de Início e Preços) conferem.

## 4. Plano técnico

- Dados, API, OpenAPI, MSW, auditoria, isolamento entre organizações: não mudam (site estático, sem rota nova nem ação que altere dado). Telas que este item pode mudar: só as novas páginas do site e, em `frontend/index.html`, `nginx.conf` e `vercel.json`, o cabeçalho de indexação; nenhuma tela do app muda.
- Abordagem (D1): site estático, sem React no navegador. As páginas são componentes React renderizados no build com `renderToStaticMarkup` (react-dom/server já instalado) para `dist-site/`; o CSS vem do Tailwind com os mesmos tokens (`src/index.css`) numa folha própria. Menu do celular com `<details>`; o formulário do recibo com um script embutido de poucas linhas. Sem nova dependência.
- Build: `vite.site.config.ts` (a criar), com duas etapas — (1) build de cliente só do CSS e das fontes a partir de `src/site/site.html`/`site.css`, (2) build `--ssr` de `src/site/prerender.tsx`; `scripts/build-site.mjs` (a criar) junta: lê o modelo do CSS gerado, renderiza cada página de `src/site/paginas.ts`, grava `dist-site/<slug>/index.html`, `404.html`, `sitemap.xml`, `robots.txt` e copia `og.png`. `package.json`: `build:site`, e `build` passa a rodar `tsc -b && vite build && npm run build:site` (o CI já roda `npm run build`).
- Dev e visual: plugin em `vite.config.ts` (a alterar) que, só em `serve`, atende `/site/<slug>` renderizando a mesma página por `ssrLoadModule` (sem MSW nem app), para o teste visual e o e2e abrirem `/site/precos`.
- Arquivos a criar em `frontend/src/site/`: `paginas.ts` (mapa slug, título, descrição, componente), `textos.pt-BR.json` (todos os textos, incluindo Termos e Privacidade, tirados do canvas e das regras RN-ASS-11 e RN-COB-16), `t.ts` (leitura de `textos` por caminho), `Layout.tsx` (cabeçalho, rodapé, `<head>`), `Inicio.tsx`, `Funcionalidades.tsx`, `Precos.tsx`, `Contato.tsx`, `Termos.tsx`, `Privacidade.tsx`, `ConferirRecibo.tsx`, `NaoEncontrada.tsx`, `prerender.tsx`, `site.css`, `site.html`, `recibo.inline.js` (texto do script do formulário; validação como em D5); `frontend/public-site/og.png` gerado por `scripts/gerar-og.mjs` com `pngjs` (já devDependency), nas cores da marca (D6). Testes ao lado: `site.test.ts` (CA1, CA4, CA5, CA7, CA8, CA9, CA10, CA11), `Precos.test.tsx` etc. com axe como nos outros, `scripts/conferir-site.mjs` (CA2, CA3, roda no `build:site`).
- Arquivos a alterar: `frontend/index.html` (meta noindex), `frontend/nginx.conf` e `frontend/vercel.json` (cabeçalho `X-Robots-Tag: noindex`), `frontend/src/test/noInternalAnchors.test.ts` (a pasta `site` sai da varredura: é site de várias páginas, em que `<a href="/precos">` é o certo; RNF-43 vale para o app com roteador), `frontend/visual/casos.ts` (casos `site-inicio`, `site-funcionalidades`, `site-precos`, `site-contato`, `site-termos`, `site-privacidade`, `site-recibo`, com rota `/site/<slug>`), `.gitignore` e `eslint.config.js` (ignorar `dist-site`, `dist-site-ssr`), `frontend/README.md` (seção curta do site), `frontend/Dockerfile` não muda.
- Reuso: tokens e fontes (`@fontsource`) do app; textos de `docs/design/canvas/Site*.dc.html` como conteúdo de partida (só o conteúdo, não o visual do canvas, RNF-60); `src/test` com axe como nos demais testes de tela; padrão de `visual/casos.ts`.
- Segurança: sem dado pessoal, sem formulário que envie dado ao servidor; links externos com `rel="noopener"`; o e-mail de privacidade é `mailto:`. Nenhum segredo.
- Riscos: (a) o resultado `/recibo/{codigo}` ainda usa o bundle do app, então a primeira parte "do site" não cobre essa tela (aceito, D5); (b) o desenho do canvas diverge da regra de preços (D3); (c) o visual do site novo pede referências novas, geradas só no container do CI; (d) o tempo de 2,5 s é medido por orçamento de bytes, não por cronômetro (D7).

## 5. Tarefas

Etapa 1: build e duas páginas piloto. Etapa 2: demais páginas, indexação e visual.

- [x] T1: criar `vite.site.config.ts`, `scripts/build-site.mjs`, `src/site/{paginas.ts,t.ts,Layout.tsx,site.css,site.html,prerender.tsx,textos.pt-BR.json}` e o script `build:site`; gerar `og.png` com `scripts/gerar-og.mjs`; a página Início já sai do build — cobre CA5 (Início), CA10 — prova: `cd frontend && npm run build:site && npx vitest run src/site/site.test.ts -t "Início|metadados"`
- [x] T2: páginas Preços e Funcionalidades (conteúdo dos valores por RN-ASS-20, "o que está incluído" e a lista de funções só do que já existe no sistema, RNF-57) — cobre CA7 — prova: `cd frontend && npx vitest run src/site/site.test.ts -t "Preços|Funcionalidades"`
- [x] T3: páginas Contato (com privacidade@ e suporte@, sem formulário nem WhatsApp, D4), Termos de uso (com o reembolso de 7 dias, RN-ASS-11) e Política de privacidade — cobre CA8 — prova: `cd frontend && npx vitest run src/site/site.test.ts -t "Contato|Termos|Privacidade"`
- [x] T4: página Conferir recibo (campo, validação e `recibo.inline.js`) e `404.html` — cobre CA12, CA14 — prova: `cd frontend && npx vitest run src/site/ConferirRecibo.test.tsx`
- [x] T5: noindex do app (`index.html`, `nginx.conf`, `vercel.json`), `sitemap.xml`, `robots.txt` e exceção da pasta `site` em `noInternalAnchors.test.ts` — cobre CA11, CA10 — prova: `cd frontend && npx vitest run src/site/site.test.ts -t "noindex|sitemap" && npx vitest run src/test/noInternalAnchors.test.ts`
- [x] T6: testes de regra do site: sem import da gestão/portal, só sete páginas, sem texto literal, cabeçalho e rodapé sem Academias/Demonstração, axe nos dois temas — cobre CA1, CA4, CA5, CA6, CA9, CA13 — prova: `cd frontend && npx vitest run src/site`
- [x] T7: `scripts/conferir-site.mjs` (orçamento de bytes de CA2 e CA3) ligado ao fim do `build:site` — cobre CA2, CA3 — prova: `cd frontend && npm run build:site`
- [x] T8: plugin de dev `/site/<slug>`, casos visuais `site-*` em `visual/casos.ts` e, no container, geração só das referências dessas telas (sem `--update-snapshots` nas demais); um e2e `@critical` em `e2e/site.spec.ts` que abre `/site/precos`, confere o título e o clique em "Criar minha academia" — cobre CA6, CA15 — prova: `cd frontend && npm run test:visual:docker -- --update-snapshots -g "site-" --workers=2` e `npm run e2e -- e2e/site.spec.ts`
- [x] T9: `README.md` do front (como gerar e abrir o site) e conferência final da etapa: `npm run lint && npm run typecheck && npx vitest related src/site --run` — não cobre critério: documenta e fecha a construção — prova: `cd frontend && npm run lint && npm run typecheck`

## 6. Decisões

- D1: site estático pré-renderizado no build, sem React nem roteador no navegador. Motivo: RNF-03 e RN-SIT-05 pedem site leve que não leve código da gestão; hidratar React traria 60 kB sem necessidade, já que as páginas são fixas. Alternativa descartada: segundo ponto de entrada Vite com hidratação (mais JS), e adotar framework de site (nova dependência).
- D2 (muda o comportamento): Academias e Demonstração não aparecem nos menus nem no rodapé até #169 e #170, e "Ver a demonstração" em Preços só entra com a #170. Motivo: RNF-57 (o que não funciona não aparece); o canvas as mostra. Alternativa: link morto ou "Em breve" (proibidos). A #169 e a #170 acrescentam o link na lista de páginas do site.
- D3 (muda o comportamento): Preços usa a regra vigente RN-ASS-20 (base R$ 150,00 e R$ 50,00 por vaga de Administrador; alunos, responsáveis e professores não pagam), não a tabela por número de alunos do canvas, que a especificação retirou em 19/11/2026. Motivo: "quando o histórico contradiz uma regra de negócio, a especificação vence". Alternativa descartada: copiar o canvas.
- D4 (muda o comportamento): Contato mostra e-mails (`suporte@` e `privacidade@`) e não tem formulário nem WhatsApp. Motivo: não há rota que receba o formulário (RNF-57) e o WhatsApp saiu da 1.0 (decisão 49, 09/12/2026). Alternativa: formulário com back-end (outro item, se o dono quiser).
- D5: Conferir recibo no site é só o formulário do código; o resultado em `/recibo/{codigo}` continua sendo a `PublicReceiptPage` do app (RN-COB-16), servida na mesma origem. Motivo: não duplicar a tela nem levar `api` e `react-query` para o site; o roteamento de `/recibo/{codigo}` ao app é da infra de domínios. Se essa tela precisar entrar no orçamento do site, o plano B é uma página `recibo` própria com `fetch` simples, em item novo.
- D6: arte de compartilhamento e visual: `og.png` 1200x630 gerado em cores do tema, sem foto, até o dono mandar arte; visual do site segue os tokens e a vitrine, não os pixels do canvas (RNF-60). Quatro estados: o site é estático, então o "sem dados" não existe; valem a página 404 e o erro do campo do recibo. Dados não mudam, logo as telas são acessíveis sem sessão.
- D7: o tempo de 2,5 s no celular é garantido por orçamento de bytes verificado no build (CA2, CA3), não por cronômetro no CI, que é instável; medida em Lighthouse fica para a verificação do dono. Faixa aceitável e plano B estão em CA2.
- D8: a URL do app e a do site vêm de `VITE_APP_URL` e `VITE_SITE_URL` (padrões `https://app.ctcore.com.br` e `https://ctcore.com.br`, domínios de exemplo na especificação); canonical, `og:url`, `og:image` e sitemap usam `VITE_SITE_URL`. Decidido pelo agente: marcar `decidido pelo agente` na issue (D2, D3 e D4 mudam o comportamento).
- Suposição: os textos de Termos e Privacidade do canvas são rascunho; o texto jurídico final é da equipe e entra editando `textos.pt-BR.json`. Se o dono quiser os textos do painel (RF-PNL-07), isso é outro item.

## Construção

- T1 — arquivos: vite.site.ts, scripts/build-site.mjs, src/site/{paginas.ts,contexto.ts,t.ts,Layout.tsx,site.css,site.html,prerender.tsx,textos.pt-BR.json,tema.inline.js}, scripts/gerar-og.mjs, public-site/og.png, package.json (build:site; build roda o site) — prova: `npm run build:site` e `vitest run src/site` → passou
- T2 — Inicio.tsx, Funcionalidades.tsx, Precos.tsx — prova: `vitest run src/site` → passou
- T3 — Contato.tsx, Termos.tsx, Privacidade.tsx (Documento em Layout.tsx) — prova: `vitest run src/site` → passou
- T4 — ConferirRecibo.tsx, recibo.inline.js, NaoEncontrada.tsx, ConferirRecibo.test.tsx — prova: `vitest run src/site/ConferirRecibo.test.tsx` → 4 passou
- T5 — index.html, nginx.conf, vercel.json, sitemap/robots no build, noInternalAnchors.test.ts (pasta site fora da varredura) — prova: `vitest run src/site src/test/noInternalAnchors.test.ts` → passou
- T6 — src/site/site.test.ts (CA1, CA4 a CA11, CA14, axe 360 px nos dois temas das sete páginas) — prova: `vitest run src/site` → 28 passou
- T7 — scripts/conferir-site.mjs ligado ao fim do build:site — prova: `npm run build:site` → JS 0,7 kB gzip, CSS 4,1 kB gzip (alvos 10 e 40), 8 HTML
- T8 — vite.site.ts (plugin siteDev, /site/<slug>), vite.config.ts, visual/casos.ts (7 casos site-*), visual/casos.test.ts, e2e/site.spec.ts — prova: `npm run test:visual:docker -- --update-snapshots -g "site-" --workers=2` → 28 referências geradas; de novo sem --update-snapshots → 28 passou; `npm run e2e -- e2e/site.spec.ts` → 1 passou
- T9 — README.md (seção "Site pré-renderizado"), eslint.config.js e .gitignore (dist-site) — prova: `npm run lint && npm run typecheck` → sem erros
Testes do item: `npx vitest run src/site src/test/noInternalAnchors.test.ts visual/casos.test.ts` → 277 passou; também passaram baseComponentClasses, src/theme e index.css.test (318 no total). `npm run build` completo → ok. Regressão não roda na construção (AGENTS.md).
Desvios: (1) em vez de `vite.site.config.ts` e build `--ssr`, o `build-site.mjs` usa a API do Vite (build do CSS e `createServer`+`ssrLoadModule` para renderizar), com o plugin `siteTokens` em `vite.site.ts` que reaproveita o trecho do index.css sem duplicar tokens; (2) cabeçalho sem `<details>`: os links quebram de linha no celular, sem JS; (3) o CSS vai inline no HTML (CSS crítico), sem arquivo; (4) o código aceito no recibo é 8 a 16 letras ou números, em grupos de 4 com hífen opcional (o back-end gera 16 sem hífen; o exemplo do canvas tem 8); (5) casos visuais usam as larguras e os temas padrão (1440 e 390, claro e escuro), 28 imagens; (6) o plugin `siteDev` só atende em desenvolvimento e o `og.png` é um arte simples sem texto (D6).
Referências visuais: visual/referencias/site-{inicio,funcionalidades,precos,contato,termos,privacidade,recibo}-{1440,390}-{claro,escuro}.png (28 arquivos, só do site). Conferidas sem --update-snapshots: 28 passou.
Docker: a imagem do Playwright já estava na máquina e foi mantida; nada novo ficou.

## Verificação

### Rodada 1 — OK — 2026-12-17, estado 57dca84e20343630b846fdf8240fdeb32a493194

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `site.test.ts` (varredura de imports) dentro de `npm test` |
| CA2 | PASSOU | `npm run build`: JS 0,7 kB gzip, CSS 4,1 kB gzip |
| CA3 | PASSOU | `conferir-site.mjs` no `build:site`, sem erro |
| CA4 | PASSOU | `site.test.ts`; `paginas.ts` com sete páginas + 404 |
| CA5 | PASSOU | `dist-site` lista index, funcionalidades, precos, contato, termos, privacidade, recibo, 404.html; teste de cabeçalho/rodapé |
| CA6 | PASSOU | `site.test.ts` e e2e `site.spec.ts` (1 passou) |
| CA7 | PASSOU | `grep -i "reembols\|7 dias" dist-site`: só `termos/index.html`; valores em `site.test.ts` |
| CA8 | PASSOU | termos contém o reembolso (grep acima) e teste |
| CA9 | PASSOU | lint sem erro; teste de texto literal |
| CA10 | PASSOU | `site.test.ts` (metadados, sitemap, robots, og.png) |
| CA11 | PASSOU | noindex em index.html, nginx.conf, vercel.json (diff); `dist-site/index.html` sem noindex |
| CA12 | PASSOU | `ConferirRecibo.test.tsx` (4 passou) |
| CA13 | PASSOU | axe nos dois temas no `site.test.ts` |
| CA14 | PASSOU | teste da 404 em `site.test.ts` |
| CA15 | PASSOU | `test:visual:docker -- -g "site-" --workers=2` sem update: 28 passou |

Comandos: `npm run lint && npm run typecheck && npm run build` → ok; `npm test` → 365 arquivos, 4287 testes passaram; `npm run e2e -- e2e/site.spec.ts` → 1 passou; visual dos casos site-* → 28 passou. Back-end não tocado (não rodou, não se aplica).
Achados: nenhum obrigatório.
Instáveis: nenhum.
Sugestões: 0.

## Entrega

O site público da plataforma passa a ser gerado como HTML pré-renderizado (`npm run build:site`, saída em `dist-site`): Início, Funcionalidades, Preços, Contato, Termos de uso, Política de privacidade, Conferir recibo e página 404. Sem código da gestão nem do portal; `app.` segue sem indexação (noindex no HTML, no nginx e no vercel.json).
Verificado na rodada 1 (`OK`, estado 57dca84e): CA1 a CA15 passaram; `npm test` com 365 arquivos e 4287 testes; e2e `site.spec.ts` (1 passou); visual `site-*` (28 referências conferidas sem `--update-snapshots`). Não há regressão nova: a `dev` (787c14ae) já está contida na branch.

Decisões que o revisor precisa conhecer: o build usa a API do Vite em vez de `--ssr` (`build-site.mjs`, plugin `siteTokens`); o CSS crítico vai inline no HTML; o código do recibo aceita 8 a 16 letras ou números, em grupos de 4 com hífen opcional; o `og.png` é uma arte simples sem texto (D6) até o dono mandar a arte.

Limitações: o plugin `siteDev` só atende em desenvolvimento; a publicação do `dist-site` na Vercel depende da configuração de hospedagem do dono (fora deste item).
