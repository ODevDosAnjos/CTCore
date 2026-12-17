# 175 — RF-AJU-04 · Novidades com abas Novidades, Em breve e Sugestões

Origem: issue #175 (Sprint 17), `docs/especificacao/15-inicio-atencao-e-busca.md` (RF-AJU-04, RF-AJU-06), RF-ACE-10, RNF-57 e decisões 40 e 45 de `docs/auditoria/decisoes-canvas.md`. Branch: `item/175-novidades-abas`.
Tempos: especificar 8 · construir 12 · verificar 45+32+7 (regressão 40+30+5, 3 rodadas) · entregar 10

## 1. Objetivo

Dar ao Coordenador e ao Administrador a página "Novidades", aberta pelo menu do avatar na gestão, com as abas Novidades (notas de versão por data e área, sem número de versão) e Em breve (previsto, sem data), mais o ponto no avatar quando há novidade que a pessoa ainda não viu. A aba Sugestões é preparada aqui (só Coordenador e Administrador), mas só aparece quando a #797 entregar o conteúdo (D2). O conteúdo vem de um arquivo versionado no repositório, editado por PR, até o Painel (#142) existir.

Fora do escopo: o formulário e a lista de Sugestões (#797); a edição de notas pelo Painel da plataforma (#142); Ajuda (não existe, RNF-57); Novidades no portal, no Professor e na equipe da plataforma; notificação por e-mail de novidade.

## 2. Requisitos

- R1 (RF-AJU-04): o menu do avatar da gestão (Coordenador e Administrador) tem o item "Novidades", que abre `/novidades` dentro da moldura da gestão; Professor, portal e Painel da plataforma não têm o item nem a rota. (D1)
- R2: a página tem as abas Novidades e Em breve (`?aba=novidades` e `?aba=em-breve`, padrão Novidades); a aba Sugestões só entra na lista quando a #797 a ligar e só para Coordenador e Administrador. (D2)
- R3: Novidades lista as notas das mais recentes para as mais antigas, cada uma com data, área do sistema, título e texto, sem número de versão.
- R4: Em breve lista o que está previsto, cada item com área, título, texto e o rótulo "Previsto", sem data.
- R5: o conteúdo das duas abas vem de um arquivo JSON versionado no repositório, publicado junto com o front; um item que sai de `emBreve` e entra em `novidades` passa a aparecer só em Novidades. (D3)
- R6: o avatar mostra um ponto quando a nota mais recente é posterior ao que a pessoa já viu; ao abrir Novidades o ponto some, também em outro aparelho (a marca é da conta). (D4)
- R7: a marca de visto é gravada no servidor, só para a conta da sessão, auditada, e vem na sessão (`account.newsSeenUntil`). (D4)
- R8: a página tem os quatro estados (carregando, vazio, erro, sem permissão), funciona a partir de 360 px, passa no axe nos dois temas, tem texto só nos arquivos pt-BR e um caso no teste visual.

## 3. Critérios de aceite

- CA1 (R1): dado o Coordenador ou o Administrador na gestão, quando abro o menu do avatar, então há "Novidades" e o clique leva a `/novidades` com a moldura; dado o Professor (moldura do portal), o portal ou a equipe da plataforma, então o item não existe e `/novidades` leva ao Início.
- CA2 (R2): dado `/novidades` sem `aba`, quando abre, então a aba Novidades está ativa; com `?aba=em-breve` abre Em breve; com `aba` inválida cai em Novidades.
- CA3 (R2): dado a lista de abas calculada para um perfil, quando a #797 não ligou Sugestões, então não há Sugestões para nenhum perfil; ligada, há só para COORDINATOR e ADMINISTRATOR e nunca para TEACHER, STUDENT e GUARDIAN. (função pura testada)
- CA4 (R3): dado um arquivo com três notas de datas diferentes, quando abro Novidades, então aparecem da mais recente para a mais antiga, com data em pt-BR, área e texto, sem "versão" nem número.
- CA5 (R4): dado itens em `emBreve`, quando abro Em breve, então cada um mostra "Previsto" e nenhuma data.
- CA6 (R5): dado o arquivo real, quando um teste o valida, então ids são únicos entre as duas listas, `date` é `AAAA-MM-DD` válida, `area` é um id de `menuGroups` ou `other`, e `novidades` está lido em ordem decrescente de data.
- CA7 (R5): dado um conteúdo de teste com o item X em `emBreve`, quando X é movido para `novidades`, então a tela mostra X só em Novidades e não mais em Em breve.
- CA8 (R6, R7): dado uma conta sem `newsSeenUntil` e uma nota mais recente, quando ela abre qualquer tela da gestão, então o avatar mostra o ponto (com nome acessível "Há novidades"); quando abre `/novidades`, então o front chama `PUT /auth/news-seen` com a data da nota mais recente e o ponto some; ao reler a sessão ele continua sem ponto.
- CA9 (R6): dado `newsSeenUntil` igual ou posterior à nota mais recente, quando a gestão abre, então não há ponto; chega nota nova (data maior), então o ponto volta.
- CA10 (R7): dado `PUT /auth/news-seen` com `{ "until": "2026-12-17" }`, quando chamo logado, então 204, a coluna da conta da sessão é atualizada e há linha de auditoria sem outros dados; com data inválida, 400; sem sessão, 401; a marca só avança (data menor que a gravada não a diminui).
- CA11 (R7): dado duas contas, quando uma grava a marca, então `GET /auth/session` da outra não muda.
- CA12 (R8): dado Novidades e Em breve, quando o conteúdo está vazio, então mostra o estado vazio; quando o conteúdo falha ao validar/carregar, estado de erro com "Tentar de novo"; carregando enquanto a sessão carrega; sem permissão (perfil sem acesso) mostra o estado padrão da moldura.
- CA13 (R8): dado a página em 360 px e 1280 px, nos dois temas, quando o axe roda, então zero violações e sem rolagem horizontal; o caso `novidades` do teste visual confere as referências.
- CA14 (R1, R8): dado "segue o padrão de rotas e telas", quando rodam `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` e um e2e, então passam e a tela abre dentro da moldura.

## 4. Plano técnico

- Dados: migração `V103__account_news_seen.sql` (usar o próximo número livre da `dev` na construção): `alter table account add column news_seen_until date;`. Sem RLS (a tabela `account` não tem; o filtro por conta é a barreira). Reversível por `drop column`; sem dado em risco.
- API: `PUT /api/v1/auth/news-seen`, corpo `{ until: date }`, 204; sessão obrigatória; `until` no formato `AAAA-MM-DD`, senão 400; grava `greatest(coalesce(news_seen_until, until), until)` só para `accountId` da sessão; audita `account.news_seen`. `AccountView` do `GET /auth/session` ganha `newsSeenUntil` (date, nulo). Quem consome `/auth/session`: o front (`SessionProvider`) e o MSW; campo novo e opcional, sem quebra.
- Interface: rota `novidades` em `routes.ts` (`area: "management"`, `roles: ["COORDINATOR","ADMINISTRATOR"]`, sem `item` de menu); `NewsPage` com `Tabs` + `useTabParam` (`?aba=`); `UserMenu` ganha a prop `newsLink` (só a gestão passa) com o item e o ponto no botão do avatar; estados vazio/erro/carregando com os componentes padrão (`docs/design/README.md`, vitrine); ponto e cartões usam só componentes base e tokens.
- Segurança: marca por conta, nunca recebe id da conta no corpo; rota fora de organização; permissão da página conferida por `roles` do mapa (a única barreira do conteúdo, que é público no bundle e sem dado pessoal); nenhuma entrada livre vai ao banco além da data validada.
- Arquivos (vistos): `frontend/src/routes.ts` (nova linha), `frontend/src/components/layout/UserMenu.tsx` (+ `UserMenu.test.tsx`), `frontend/src/features/permissions/ManagementShell.tsx` (passa `newsLink` e o estado "não visto"), `frontend/src/features/auth/SessionProvider.tsx` (tipo `account.newsSeenUntil`), `frontend/src/i18n/` pt-BR (chaves `news.*` e `layout.userMenu.news`), `frontend/src/mocks/handlers.ts` (+ teste `*.msw.test.ts`), `frontend/visual/casos.ts` e `telas.visual.ts` (caso `novidades`), `docs/openapi.yaml` (`/auth/news-seen`, `AccountView.newsSeenUntil`), `backend/.../identity/SessionService.java` (`AccountView` e a consulta), `AuthController` ou novo `AccountNewsController` na mesma pasta (rota `PUT`). A criar: `frontend/src/features/news/{NewsPage.tsx,NewsPage.test.tsx,novidades.json,content.ts,content.test.ts,tabs.ts,tabs.test.ts,useNewsSeen.ts}`, `frontend/e2e/novidades.spec.ts`, migração acima, `backend/src/test/java/br/com/ctcore/identity/AccountNewsIT.java`.
- Reuso: `Tabs`, `useTabParam`, `PageHeader`, estados padrão de tela, `useSession`/`useReloadSession` (releitura da sessão após o `PUT`), `menuGroups` (nomes das áreas, `menu.groups.<id>`), `AccountAudit`, o modelo de IT de `AccountProfileIT`.
- Riscos: item sem `liberada` de #797 não traz Sugestões (D2), mas o "Pronto quando" pede três abas: a lista de abas já nasce pronta para a #797; o `PUT` e a sessão mudam o contrato em `docs/openapi.yaml` e no MSW juntos (`ContractRoutesTest` reprova se faltar); teste de componente que lê data usa `vi.setSystemTime` (nenhuma data "de hoje" no código: a data vem do JSON).

## 5. Tarefas

Etapa 1 · servidor e contrato

- [x] T1: migração `V103`, `AccountView.newsSeenUntil` na sessão, `PUT /auth/news-seen` com auditoria; contrato e MSW (`PUT` e o campo na sessão) — cobre CA10, CA11 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=AccountNewsIT -Djacoco.skip=true` e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`; no front `npx vitest run src/mocks/news.msw.test.ts`

Etapa 2 · tela

- [x] T2: conteúdo e regras puras: `novidades.json` (notas e itens reais iniciais, textos em pt-BR sem fornecedor nem função inexistente), `content.ts` (tipos, ordenação, `latestDate`, `hasUnseen(content, seenUntil)`), `tabs.ts` (`newsTabs(role, {suggestions})`) — cobre CA3, CA6, CA9 — prova: `npx vitest run src/features/news/content.test.ts src/features/news/tabs.test.ts`
- [x] T3: `NewsPage` com as abas, os quatro estados e os textos pt-BR; rota `novidades` em `routes.ts` — cobre CA2, CA4, CA5, CA7, CA12 — prova: `npx vitest run src/features/news/NewsPage.test.tsx src/routes.test.ts`
- [x] T4: `UserMenu` com `newsLink` e o ponto, `ManagementShell` passando-os, `useNewsSeen` (envia o `PUT` ao abrir a página e relê a sessão) — cobre CA1, CA8 — prova: `npx vitest run src/components/layout/UserMenu.test.tsx src/features/news src/features/permissions/ManagementShell.test.tsx`
- [x] T5: e2e `novidades.spec.ts` (abre pelo avatar, ponto some, Professor não vê, 360 px, axe nos dois temas) e padrão de rotas — cobre CA1, CA8, CA13, CA14 — prova: `npm run e2e -- e2e/novidades.spec.ts` e `npx vitest run src/shell.test.ts src/noInternalAnchors.test.ts src/routePattern.test.ts` (nomes de arquivo a confirmar na construção)
- [x] T6: caso `novidades` (Novidades e Em breve, desktop e celular, dois temas) no teste visual com os dados no MSW; gerar só essas referências — cobre CA13 — prova: `npm run test:visual:docker -- --update-snapshots -g "novidades"` e depois sem `--update-snapshots`; a vitrine não muda (sem componente base novo)

## 6. Decisões

- D1: Novidades só na moldura da gestão (Coordenador e Administrador). Motivo: a issue diz "aberta pelo menu do avatar na gestão" e a #786 deixou o Professor na moldura do portal. Alternativa: mostrar também ao Professor; descartada.
- D2 (muda o comportamento): a aba Sugestões não aparece enquanto a #797 não existir. Motivo: RNF-57 (nada visível que não funciona) vale mais que "as três abas" do "Pronto quando"; a #797 já nasce "Depois de #175" e liga a aba com uma linha em `tabs.ts`. O requisito de perfil (só Coordenador e Administrador) fica testado na função de abas (CA3). Alternativa: aba com estado "em breve" ou desabilitada; descartada pela RNF-57. Decisão do agente: pôr `decidido pelo agente` na issue.
- D3: o arquivo fica em `frontend/src/features/news/novidades.json`, não em `docs/novidades.json`, porque o Docker do front tem contexto só `frontend/` e o conteúdo precisa ir no bundle ("publicado junto com o sistema"). A issue só dá `docs/novidades.json` como exemplo. Um teste (CA6) impede que o arquivo quebre. Alternativa: servir pelo back-end a partir de `docs/`; descartada (Dockerfile e rota a mais sem ganho).
- D4 (muda o comportamento): "visto" é por conta, no servidor, como data da nota mais recente vista (`news_seen_until`), e não por navegador. Motivo: a regra diz "ainda não vista pela pessoa"; a data da nota (e não o relógio) evita nota publicada no mesmo dia da visita ficar sem ponto e dispensa `Clock`. Alternativa: `localStorage`; descartada (por aparelho, perde ao limpar o navegador).
- D5: ponto e rótulo "Previsto" seguem o padrão do sistema (`docs/design/README.md`) e não o `Novidades.dc.html` (histórico, RNF-60).
- D6: nomes das áreas das notas usam os grupos do menu (`menuGroups`) mais `other` ("Geral"), sem criar lista nova.
- Suposição: o conteúdo inicial do arquivo é escrito na construção a partir do que a `dev` já entrega (sem inventar função futura); se o dono quiser outro texto, edita o JSON por PR.
- Suposição: `ManagementShell` é a moldura única de Coordenador e Administrador (issue 789); se o Painel da plataforma reaproveitar o `UserMenu`, `newsLink` fica desligado por padrão.

## Construção

- T1 — `V103__account_news_seen.sql`, `AccountNewsController.java`, `SessionService.java`, `docs/openapi.yaml`, `mocks/handlers.ts`, `AccountNewsIT.java`, `news.msw.test.ts` — prova: IT `AccountNewsIT` → 2 testes ok; `OpenApiContractTest,ContractRoutesTest` → ok; `news.msw.test.ts` → ok
- T2 — `features/news/{novidades.json,content.ts,tabs.ts}` + testes — prova: vitest `features/news` → ok
- T3 — `NewsPage.tsx`, `routes.ts`, `App.tsx`, `pt-BR.json` + teste — prova: vitest `NewsPage.test.tsx routes.test.ts` → ok
- T4 — `UserMenu.tsx`, `ManagementShell.tsx`, `SessionProvider.tsx`, `useNewsSeen.ts` + testes — prova: vitest → ok
- T5 — `e2e/novidades.spec.ts` — prova: `npm run e2e -- e2e/novidades.spec.ts` → 2 passed (claro e escuro); `shell.test.ts noInternalAnchors.test.ts routePattern.test.ts` → ok
- T6 — `visual/casos.ts` + 8 referências — prova: `npm run test:visual:docker -- -g "novidades" --workers=2` → 8 passed (sem `--update-snapshots`)
Testes do item: vitest dos 10 arquivos (122 testes) ok; `lint` e `typecheck` ok.
Desvios: migração renumerada de V102 para V103 (a `dev` já tem V102__platform_organization_actions); `numeracao.sh` ok; arquivo `target/classes` obsoleto do V102 removido (artefato de build).
Referências visuais: `frontend/visual/referencias/novidades-{1440,390}-{claro,escuro}.png` e `novidades-em-breve-{1440,390}-{claro,escuro}.png` (novas).

## Verificação

### Rodada 1 — OK — 2026-12-17, estado ce4cfff76d0c8d5a25c832dae51a62173ec7e190

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | NewsPage.test (Professor sem item, /novidades fora) e UserMenu.test; e2e Professor sem item no menu |
| CA2, CA5 | PASSOU | NewsPage.test: ?aba=em-breve, aba inválida, Previsto sem data |
| CA3 | PASSOU | tabs.test.ts |
| CA4 | PASSOU | NewsPage.test: ordem, data pt-BR, sem "versão" |
| CA6 | PASSOU | content.test.ts valida o arquivo real |
| CA7 | PASSOU | NewsPage.test CA7 |
| CA8, CA9 | PASSOU | NewsPage.test (ponto, PUT, some), content.test hasUnseen, e2e 2 passed |
| CA10, CA11 | PASSOU | AccountNewsIT 2 testes ok (204, auditoria, só avança, 400, 401, outra conta intacta) |
| CA12 | PASSOU | NewsPage.test: vazio, erro com Tentar de Novo, carregando; sem permissão pelo `roles` da rota |
| CA13 | PASSOU | axe no vitest e no e2e (claro/escuro, 360 px, sem rolagem horizontal); visual 8 passed |
| CA14 | PASSOU | `npm test` inteiro (inclui shell, noInternalAnchors, routePattern) ok; e2e abre na moldura |

Comandos: `npm run lint && typecheck && build` ok; `npm test` 369 arquivos, 4309 testes ok; `npm run e2e -- e2e/novidades.spec.ts` 2 passed; `test:visual:docker -- -g novidades --workers=2` 8 passed por caso (novidades e novidades-em-breve, 1440/390, claro/escuro); `AccountNewsIT` 2 ok; `mvnw test` 219 ok.
Instáveis: nenhum.
Achados:
- sugestão, código, AccountNewsController.markSeen — `until` no futuro distante é aceito e silenciaria o ponto das notas seguintes dessa conta; considerar limitar a data (exigiria relógio injetado).

## Entrega

- O que muda: página "Novidades" na gestão (abas Novidades, Em breve e Sugestões, esta só quando a #797 existir), ponto no avatar para novidade não vista, conteúdo em `frontend/src/features/news/novidades.json`, rota `PUT /auth/news-seen` com auditoria e migração `V103__account_news_seen.sql` (renumerada, a `dev` já tem V102).
- Verificado: rodada 4 OK (estado `2b52c3bda4d45905812e74eb722326965188895e`), depois do merge de `origin/dev` (#142, conflito em `mocks/handlers.ts` resolvido; migração renumerada para `V104__account_news_seen.sql`, pois a #142 usa `V103`). Antes, rodada 3 (merge de #138 e correção do CI do PR 1001): 4 referências do menu do avatar regeradas (item "Novidades" no menu, exceção 2 do "Escopo das telas") e `e2e/assinatura.spec.ts` com `.first()` no seletor (fora do item, para destravar o CI; instável de seletor). Conferência visual local com 16 casos passando; `AccountNewsIT` e `mvnw test` verdes.
- Instável fora do item: `DeleteAccountCard.test.tsx` > "sem permissão: 403" falhou 1 vez na suíte inteira e passou 3 de 3 isolado; registrado na #978.
- Decisões do agente: aba Sugestões escondida até a #797 (RNF-57), registrada em "Decisões" (D2).
- Limitação: `until` futuro distante é aceito pelo PUT e silenciaria as notas seguintes da conta; limitar a data exige relógio injetado (sugestão da verificação, fora deste item).
- Fora do escopo: nenhuma tela extra; a issue #175 segue o fluxo de merge do PR.

## Construção (correção)

### Correção da entrega
- conflito com a base: `git merge origin/dev` (traz #138) — conflito só em `frontend/src/mocks/handlers.ts` (imports e rotas do MSW); resolvido mantendo as duas versões (`platformAction` e as rotas `/platform/organizations/{id}/*` da `dev` + `/auth/news-seen` do item); commit `Merge origin/dev into item/175`; `numeracao.sh` ok (V103 segue livre) — prova: `lint` e `typecheck` ok; `vitest run src/mocks src/features/news UserMenu ManagementShell routes.test.ts` → 78 arquivos, 615 testes ok
- Causa da rodada: produto/base (conflito de mesclagem), sem mudança de regra.

### Rodada 2 — OK — 2026-12-17, estado cd8633891c742b8e751c36b9bab871bf5e30cfe5

Mudança desde a rodada 1: merge de `origin/dev` (#138), conflito só em `mocks/handlers.ts`, resolvido mantendo as duas versões (imports `platformAction` e `getNewsSeen`/`news-seen` presentes; rotas da #138 e do item lado a lado). Todos os critérios mantidos da rodada 1 e reconferidos pela regressão abaixo (CA10 e CA11 pelo IT, CA8, CA9 e CA12 pelo vitest e e2e, CA13 pelo visual).

Comandos: `npm run lint && typecheck && build` ok; `npm test` 370 arquivos, 4314 ok e 1 falha em `DeleteAccountCard.test.tsx` (sem permissão: 403), arquivo que o item não toca; 3 execuções isoladas com `--maxWorkers=2` → 14 de 14 passaram; `e2e/novidades.spec.ts` 2 passed; `test:visual:docker -- -g novidades --workers=2` 8 passed; `mvnw test` 220 ok; `AccountNewsIT` 2 ok; `numeracao.sh` ok (V103 livre).
Instáveis: `DeleteAccountCard.test.tsx` > "sem permissão: 403" — 1 falha na suíte inteira, 0 falhas em 3 execuções isoladas (fora do item).
Achados:
- sugestão (mantida da rodada 1): limitar `until` futuro em `AccountNewsController.markSeen` (exige relógio injetado).

### Correção da entrega (CI do PR 1001)
- CI vermelho em 3 pontos: (1) visual `moldura-menu-avatar` e `moldura-celular-menu` (1440 claro/escuro): o menu do avatar ganhou o item "Novidades"; mudança pedida pelo item (componente `UserMenu`), imagem conferida; referências regeradas — arquivos: `frontend/visual/referencias/moldura-menu-avatar-1440-{claro,escuro}.png`, `moldura-celular-menu-1440-{claro,escuro}.png` — prova: `npm run test:visual:docker -- --update-snapshots -g "moldura-menu-avatar|moldura-celular-menu" --workers=2` → 8 passed (exceção 2 do "Escopo das telas"). (2) e2e `assinatura.spec.ts:38`: `getByText(/A assinatura funciona até/)` casa o aviso e a faixa ao mesmo tempo (strict mode); item não toca assinatura; seletor ganhou `.first()` — prova: `npm run e2e -- e2e/assinatura.spec.ts e2e/novidades.spec.ts` → 5 passed. (3) `StepStudent.test.tsx` CA4 (corte da foto): falha igual na `dev` (head 019e6a5f), instável já registrada na #967; fora do item, sem mudança.
- Causa da rodada: (1) produto (referência visual de mudança pedida), (2) teste instável/seletor frágil de outro item, (3) teste instável.
- Desvio: tocar `e2e/assinatura.spec.ts` (fora do item) só para destravar o CI.

### Rodada 3 — OK — 2026-12-17, estado dd432ac9dbf409650514d119542e468a7b75b0f4

Mudança desde a rodada 2: seletor `.first()` em `e2e/assinatura.spec.ts:38` (strict mode, fora do item, desvio registrado) e 4 referências visuais do menu do avatar regeradas (`moldura-menu-avatar-1440-{claro,escuro}`, `moldura-celular-menu-1440-{claro,escuro}`). Imagem `moldura-menu-avatar-1440-claro` conferida: a única mudança visível é o item "Novidades" no menu (exceção 2 do "Escopo das telas"). CA1 a CA14 mantidos da rodada 2; CA1 e CA13 reconferidos abaixo.

Comandos: `npm run lint` e `typecheck` ok; `npm run e2e -- e2e/assinatura.spec.ts e2e/novidades.spec.ts` 5 passed; `test:visual:docker -- -g "moldura-menu-avatar|moldura-celular-menu|novidades" --workers=2` 16 passed (sem `--update-snapshots`); vitest de `features/news`, `UserMenu`, `ManagementShell`, `shell`, `noInternalAnchors`, `routePattern` 46 ok. Back-end sem mudança desde a rodada 2 (IT e `mvnw test` mantidos).
Instáveis: nenhum nesta rodada (`StepStudent.test.tsx` CA4 já registrado na #967, fora do item).
Achados:
- sugestão (mantida): limitar `until` futuro em `AccountNewsController.markSeen` (exige relógio injetado).

### Correção da entrega (conflito com a base, #142)
- conflito com a base: `git merge origin/dev` (traz #142) — conflito só em `frontend/src/mocks/handlers.ts` (imports), resolvido mantendo as duas versões; commit `Merge origin/dev into item/175`. Número repetido: a #142 usou `V103__platform_notices.sql`; migração do item renumerada para `backend/src/main/resources/db/migration/V104__account_news_seen.sql` (`git mv`; nenhuma referência a V103 no código) — prova: `bash infra/scripts/numeracao.sh` ok; `AccountNewsIT` 2 ok; `lint` e `typecheck` ok; `vitest run src/mocks src/features/news UserMenu ManagementShell routes.test.ts shell noInternalAnchors routePattern` → 996 ok.
- Causa da rodada: produto/base (conflito de mesclagem e número repetido de migração), sem mudança de regra.

### Rodada 4 — OK — 2026-12-17, estado 2b52c3bda4d45905812e74eb722326965188895e

Mudança desde a rodada 3: merge de `origin/dev` (#142) com conflito em `mocks/handlers.ts` (resolvido, as duas versões) e migração renumerada para `V104__account_news_seen.sql` (`V103` passou a ser da #142). Nenhuma referência a V103 restante; `numeracao.sh` ok. CA1 a CA14 mantidos da rodada 3 e reconferidos pela regressão abaixo (CA10 e CA11 pelo IT com a migração nova; CA8, CA9, CA12 pelo vitest e e2e; CA13 pelo visual).

Comandos: `npm run lint`, `typecheck` e `build` ok; `npm test` 372 arquivos, 4335 testes ok; `npm run e2e -- e2e/novidades.spec.ts` 2 passed; `test:visual:docker -- -g "novidades|moldura-menu-avatar|moldura-celular-menu" --workers=2` 16 passed (sem `--update-snapshots`); `AccountNewsIT` 2 ok; `mvnw test` 220 ok.
Instáveis: nenhum.
Achados:
- sugestão (mantida): limitar `until` futuro em `AccountNewsController.markSeen` (exige relógio injetado).
