# 905 — Portal: Minha conta com a aba Meus dados

Origem: issue #905 (Sprint 11.6 · Telas, item P18; módulo: portal), RF-POR-07 e RF-POR-01 (`docs/especificacao/14-portal-do-aluno.md`), RF-ACE-04 e RF-ACE-10 (`02-contas-e-acesso.md`), RN-POR-08, decisão 65 de `docs/auditoria/decisoes-canvas.md` (Decisão do dono de 10/12/2026), regras R1 a R15 de `docs/design/README.md`, RNF-56 e RNF-57. Branch: `item/905-portal`.

Tempos: especificar 3 · construir 125 · verificar 75 (regressão 55) · entregar 3

## 1. Objetivo

O que era a aba "Minhas informações" do portal (`/portal/minhas-informacoes`) passa a ser a aba **Meus dados** de Minha conta (`/conta?aba=meus-dados`), para Aluno e Responsável, no portal completo e no reduzido. A barra do portal perde a aba "Minhas informações" (RF-POR-01: Início, Agenda, Financeiro e Avisos; no reduzido, só Financeiro); Minha conta se abre pelo menu do avatar (RF-ACE-10). O endereço antigo redireciona para a aba, mantendo `?aluno=`.

Fora do escopo: mudar o conteúdo das seções (dados pessoais, treinos, plano, graduação, preferências, termos, pedidos); "Baixar meus dados" e "Excluir minha conta" (já em Privacidade); API, banco e OpenAPI (nenhuma rota muda); a Minha conta da gestão e do Professor.

## 2. Requisitos

- R1: Em Minha conta do portal, Aluno e Responsável têm a aba **Meus dados** (`?aba=meus-dados`) com o conteúdo de Minhas informações; o Professor não a tem. (D1)
- R2: `/portal/minhas-informacoes` redireciona (substitui o histórico) para `/conta?aba=meus-dados`, mantendo a consulta do endereço antigo, em especial `?aluno=`. (D2)
- R3: A barra do portal (em cima e embaixo) não tem mais a aba "Minhas informações"; o portal reduzido fica só com Financeiro. (D3)
- R4: A aba Meus dados mantém o aluno escolhido em `?aluno=`, sem perder `?aba=`; com mais de um aluno na conta mostra o seletor de alunos, e o título da página continua "Minha Conta". (D4)
- R5: A aba tem os quatro estados (carregando, vazio, erro, sem permissão), funciona a partir de 360 px, passa no axe nos dois temas e usa só textos pt-BR. No reduzido mostra dados pessoais, contato da unidade, preferências e termos, sem treinos, plano, graduação nem pedidos (RN-POR-08).
- R6: Não há dois lugares para a mesma função: o cartão "Minha conta" e a linha de atalho para `/conta`, que ficavam em Minhas informações, saem de Meus dados, porque Segurança, Notificações e Privacidade estão na mesma página. (D5)
- R7: Todo link interno que apontava para Minhas informações (voltar de Pedidos e da Carteirinha, voltar de Minha conta no celular) aponta para o destino novo, e nenhum texto de tela chama a aba de "Minhas informações". (D6)
- R8: Segue o padrão de rotas e telas (RNF-56): aba em `?aba=`, mapa de rotas, sem `window.history` nem `<a href>` interno.

## 3. Critérios de aceite

- CA1 (R1): dado um Aluno ou Responsável em `/conta`, quando abre Minha conta, então vê as abas Perfil, Meus dados, Segurança, Notificações e Privacidade, e `?aba=meus-dados` abre Meus dados com dados pessoais, treinos, plano, graduação, termos e pedidos.
- CA2 (R1): dado um Professor (moldura do portal), quando abre `/conta?aba=meus-dados`, então a aba não existe e a tela mostra a aba Perfil.
- CA3 (R2): dado um Aluno em `/portal/minhas-informacoes?aluno=<id>`, quando a página carrega, então o endereço vira `/conta?aba=meus-dados&aluno=<id>` e o histórico não ganha entrada.
- CA4 (R2): dado o mapa de rotas, quando se lê `portalInfo`, então tem `redirect: "/conta?aba=meus-dados"` e nenhuma tela própria.
- CA5 (R3): dado Aluno completo, Aluno reduzido e Professor, quando se calculam as abas do portal, então são `home, portalAgenda, portalFinance, portalAnnouncements`, `portalFinance` e as do Professor, sem `portalInfo`; e em `/conta` nenhuma aba da barra fica marcada como página atual.
- CA6 (R4): dado Responsável com dois alunos, quando troca o aluno no seletor, então `?aluno=` muda, `?aba=meus-dados` permanece e os dados são os do outro aluno; sem `?aluno=` vale o primeiro.
- CA7 (R5): dados em carregamento, erro (com "Tentar de novo"), 403 e conta sem aluno, quando a aba abre, então mostra o estado correspondente na área central, sem mexer na moldura nem nas outras abas.
- CA8 (R5): dado o portal reduzido, quando abre Meus dados, então vê dados pessoais, contato da unidade, preferências, termos e a nota do reduzido, sem treinos, plano, graduação nem pedidos; editar contato continua funcionando.
- CA9 (R5): dado 360 px e 1024 px, nos temas claro e escuro, quando a aba abre, então não há rolagem horizontal nem violação do axe.
- CA10 (R6): dado Meus dados, quando se procura "Minha conta" como cartão ou link, então não há (Segurança e Privacidade continuam acessíveis pelas abas).
- CA11 (R7): dado Pedidos e Carteirinha, quando se usa "Voltar" sem histórico, então vai a `/conta?aba=meus-dados`; no celular, "Voltar" de Minha conta leva ao Início (ao Financeiro no reduzido); o texto "Minhas informações" não aparece nos arquivos de tradução de tela.
- CA12 (R8): dado `npm test`, quando roda `shell.test`, `noInternalAnchors.test` e `routePattern.test` (os testes de padrão de rotas), então passam, e um e2e abre Meus dados dentro da moldura do portal.
- CA13: dado o teste visual, quando roda `portal-informacoes*`, `portal-editar-contato`, `portal-revogar-imagem`, `portal-reduzido-info`, `portal-celular-topo`, `conta-aluno*`, então as referências novas da Meus dados estão commitadas e as demais do portal não mudam.

## 4. Plano técnico

- Dados: não muda.
- API: não muda (mesmas rotas `GET /portal/info` e afins; OpenAPI e handlers MSW de dados ficam como estão).
- Interface: Minha conta do portal ganha a aba `meus-dados` (Aluno e Responsável), depois de Perfil; o conteúdo é o de `PortalInfoPage` sem título próprio (a página tem o título "Minha Conta"), com o seletor de alunos e as seções existentes. A barra do portal perde "info". Voltar de Pedidos, Carteirinha e do celular apontam para os endereços novos.
- Segurança: a rota continua sendo de sessão (`both`); a aba só aparece para STUDENT e GUARDIAN e o servidor continua negando a gestão (403 em `/portal/info`, já coberto). Sem dado novo.
- Arquivos (todos vistos no repositório), em `frontend/`:
  - `src/routes.ts`: `portalInfo` ganha `redirect: "/conta?aba=meus-dados"`; `portalTabs` perde a entrada `info`; `PortalTabDef.icon` pode perder `User` se ficar sem uso.
  - `src/App.tsx`: a rota `portalInfo` renderiza `<Moved to={r.redirect} />` (como `managementRoutes`, mas na área do portal, sem `RequireArea`); remove o import de `PortalInfoPage`.
  - `src/features/portal/PortalTabs.tsx`: tira o ramo `id === "info"` do cálculo de `active` e o ícone `User`.
  - `src/features/account/AccountPage.tsx`: `TABS` por papel (`meus-dados` só para STUDENT e GUARDIAN, ids calculados com `useMemo`); `content["meus-dados"]` = nova `MyDataTab`; o link "Voltar" do portal vai a `/` (o Início cai no Financeiro no reduzido, RN-POR-08).
  - `src/features/portal/PortalInfoPage.tsx`: vira `MyDataTab` (renomear para `src/features/account/MyDataTab.tsx` ou manter o arquivo com o novo nome exportado); sem `PortalHeading`; o seletor troca `?aluno=` com `setParams((p) => { const n = new URLSearchParams(p); n.set("aluno", id); return n; }, { replace: true })` para manter `aba`; remove `PortalAccountCard` e o `LinkRow` para `/conta`.
  - `src/features/portal/PortalSettings.tsx`: remove `PortalAccountCard`; `PortalRequestsPage.tsx` (linha 75) e `PortalCardPage.tsx` (linha 42): destino `/conta?aba=meus-dados`.
  - `src/i18n/pt-BR.json`: `account.tabs.meus-dados` = "Meus dados"; remove `portalShell.tabs.info`, `portalShell.tabsShort.info`, `portalInfo.account.*`, `portalInfo.accountReduced`, `portalInfo.menu.account` (se sem uso), `portalInfo.label`/`title`/`mobileTitle` (sem uso); troca "Minhas informações" em `imageUseHint` (linha 5937) por "Minha conta › Meus dados".
  - Testes a ajustar: `routes.test.ts` (linhas 169 e 170), `PortalInfoPage.test.tsx`, `AccountPage.test.tsx`, `PortalShell.test.tsx`, `PortalStates.test.tsx`, `PortalCardPage.test.tsx`, `PortalRequestsPage.test.tsx`, `PortalTermPage.test.tsx`, `PortalAgendaPage.test.tsx` (as que citam o endereço ou a aba antiga), `mocks/portal-info.msw.test.ts` e `mocks/cenarios-portal.msw.test.ts` só se citarem o endereço; `e2e/portal-minhas-informacoes.spec.ts` (abre por `/conta?aba=meus-dados`, mantém axe e 360/1024 px, nos dois temas, mais o caso do redirecionamento).
  - Visual: `visual/casos.ts` (rotas dos casos `portal-*` de informações para `/conta?aba=meus-dados`; `portal-celular-topo` e `portal-reduzido-info` idem) e `visual/telas.visual.ts` (linha 651, `history.pushState` para o endereço antigo; e o passo `informacoesCanvas`, linha 566, que continua valendo); regerar só as referências desses casos em `frontend/visual/referencias`.
  - `src/mocks/handlers.ts`: comentários que citam "Minhas informações" (linhas 2059, 6826, 7059) viram "Meus dados"; sem mudança de comportamento.
- Reuso: `useTabParam`, `Tabs`, `Moved`, `usePortalInfo`, `PortalPersonalData`, `PortalTrainings`, `PortalGraduation`, `PortalSettings`, `PortalHeading` (só no cabeçalho da Minha conta do portal, que já o usa).
- Riscos: `setParams({ aluno })` apagaria `aba` (coberto por CA6); `useBelowSm` e o layout de uma coluna no celular precisam funcionar dentro da aba; teste que procura "Minhas informações" na barra falha (ajustar); `baseComponentClasses.test.ts` e `telasCanvas`/`tokens` devem rodar na construção; a leitura de `#NNN` em comentário quebra teste (escrever "issue 905").
- Telas que este item pode mudar: Minha conta do portal (`/conta`, Aluno e Responsável, aba Meus dados nova), a barra do portal (aba removida; afeta o visual de todas as telas do portal em `/portal/*` e `/`, só pela barra, e deve ser conferido caso a caso), Pedidos e Carteirinha (só o destino do "Voltar"). Nenhuma tela da gestão.

## 5. Tarefas

- [x] T1: Mapa de rotas e App: `portalInfo` com `redirect`, rota renderiza `Moved`, `portalTabs` sem `info`, `PortalTabs` sem o ramo `info` — cobre CA3, CA4, CA5 — prova: `npx vitest run src/routes.test.ts src/features/portal/PortalShell.test.tsx` (de dentro de `frontend/`)
- [x] T2: Criar `MyDataTab` a partir de `PortalInfoPage` (sem título, seletor que preserva `aba`, sem `PortalAccountCard` nem `LinkRow` para `/conta`), remover `PortalAccountCard` — cobre CA6, CA7, CA8, CA10 — prova: `npx vitest run src/features/account/MyDataTab.test.tsx src/features/portal/PortalStates.test.tsx`
- [x] T3: `AccountPage`: aba `meus-dados` por papel, "Voltar" do celular, destino do voltar em Pedidos e Carteirinha — cobre CA1, CA2, CA11 — prova: `npx vitest run src/features/account/AccountPage.test.tsx src/features/portal/PortalCardPage.test.tsx src/features/portal/PortalRequestsPage.test.tsx`
- [x] T4: Textos em `pt-BR.json` (aba nova, chaves sem uso removidas, `imageUseHint`) e comentários do MSW — cobre CA11 — prova: `npm run lint` e `npx vitest run src/i18n`
- [x] T5: Ajustar os demais testes que citam o endereço ou a aba antiga (`PortalTermPage`, `PortalAgendaPage`, `portal-info.msw`, `cenarios-portal.msw`) — não cobre critério novo: mantém a regressão do item verde — prova: `npx vitest related src/routes.ts src/features/account/AccountPage.tsx --run`
- [x] T6: E2e `portal-minhas-informacoes.spec.ts` abrindo Meus dados em `/conta?aba=meus-dados` (360 e 1024 px, claro e escuro, axe, sem rolagem horizontal) e o redirecionamento do endereço antigo com `?aluno=`; registrar "segue o padrão de rotas e telas" — cobre CA9, CA12 — prova: `npm run e2e -- e2e/portal-minhas-informacoes.spec.ts`
- [x] T7: Rodar os testes de padrão (`shell.test`, `noInternalAnchors.test`, `routePattern.test`, `baseComponentClasses.test`, telasCanvas, tokens) — cobre CA12 — prova: `npx vitest run src/test`
- [x] T8: Visual: atualizar `casos.ts` e `telas.visual.ts` e regerar só as referências afetadas (`portal-informacoes`, `portal-informacoes-aviso`, `portal-editar-contato`, `portal-revogar-imagem`, `portal-reduzido-info`, `portal-celular-topo`, e as que mostram a barra do portal se a diferença for só a aba removida, com a imagem de diferença conferida e registrada) — cobre CA13 — prova: `npm run test:visual:docker -- --update-snapshots -g "portal-informacoes|portal-editar-contato|portal-revogar-imagem|portal-reduzido-info|portal-celular-topo" --workers=2`
- [x] T9: Conferir R1 a R15 de `docs/design/README.md` na aba, registrar no arquivo do item — cobre CA9 — prova: conferência manual registrada na seção Construção

## 6. Decisões

- D1 (muda o comportamento): aba Meus dados só para Aluno e Responsável, na ordem Perfil, Meus dados, Segurança, Notificações, Privacidade; sem `aba` a Minha conta continua abrindo Perfil. Motivo: o Professor não tem dados de aluno (`/portal/info` é de aluno) e a especificação diz que o Perfil do portal só mostra vínculos; alternativa descartada: Meus dados como primeira aba (muda o que todos veem ao abrir Minha conta).
- D2: o redirecionamento usa o mecanismo `redirect` do mapa de rotas e o componente `Moved` (que preserva `?aluno=`), em vez de um componente novo; vale para o portal também (hoje só a gestão o usa).
- D3 (muda o comportamento): sai a aba "Minhas informações" da barra, como diz RF-POR-01; no portal reduzido sobra só Financeiro, e a Minha conta vem pelo menu do avatar (RF-ACE-10), que já existe nas duas molduras. Alternativa descartada: manter uma aba "Minha conta" na barra (contraria RF-POR-01 e RF-ACE-10, "nenhuma função em dois lugares").
- D4: o título da página é "Minha Conta" e o seletor de alunos fica dentro da aba, acima das seções; o nome do aluno deixa de ser o título.
- D5: o cartão "Minha conta" e a linha de atalho de Meus dados saem, por serem links para a própria página (RF-ACE-10, nenhuma função em dois lugares). A especificação de RF-POR-07 ainda lista "Minha conta (senha, e-mail, duas etapas, sessões)" dentro da aba: lido como o conteúdo que a aba Segurança já tem; se o dono quiser a lista repetida, é um ajuste de especificação. Registrar a decisão com a etiqueta `decidido pelo agente`.
- D6: "Voltar" de Minha conta no celular leva ao Início (`/`), que no reduzido vai ao Financeiro (RN-POR-08), porque a aba de origem deixou de existir.
- Suposição: não há link de e-mail ou notificação do back-end para `/portal/minhas-informacoes` (busca em `backend/` e `docs/openapi.yaml` sem resultado); se existir um, o redirecionamento o cobre.

## Construção

- T1 — arquivos: `frontend/src/routes.ts` (`portalInfo` com `redirect`, `portalTabs` sem `info`, ícone `User` fora), `src/App.tsx` (rota renderiza `Moved`), `src/features/portal/PortalTabs.tsx` (sem o ramo `info`), `routes.test.ts`, `PortalShell.test.tsx`, `OrgMark.test.tsx` — prova: `npx vitest run src/routes.test.ts src/features/portal/PortalShell.test.tsx` → 93 passed.
- T2 — arquivos: `PortalInfoPage.tsx` virou `src/features/account/MyDataTab.tsx` (sem `PortalHeading`, seletor que mexe só em `aluno`, sem `PortalAccountCard` nem `LinkRow`/atalho para `/conta`); `PortalAccountCard` removido de `PortalSettings.tsx`; `LinkRow` removido de `PortalMenuRows.tsx` (ficou sem uso); `PortalInfoPage.test.tsx` virou `MyDataTab.test.tsx` — prova: `npx vitest run src/features/account/MyDataTab.test.tsx src/features/portal/PortalStates.test.tsx` → passou (31 do MyDataTab; PortalStates na rodada da pasta).
- T3 — arquivos: `AccountPage.tsx` (aba `meus-dados` só para STUDENT e GUARDIAN, ids em `useMemo`; "Voltar" do celular vai a `/`; sem o rótulo "Minhas Informações" no cabeçalho), `PortalCardPage.tsx` e `PortalRequestsPage.tsx` (voltar para `/conta?aba=meus-dados`), `AccountPage.test.tsx` (Aluno com cinco abas, Professor sem a aba), `PortalCardPage.test.tsx`, `PortalRequestsPage.test.tsx` — prova: `npx vitest run src/features/account src/features/portal` → passou (428 testes, 1 instável fora do item, ver Desvios).
- T4 — arquivos: `src/i18n/pt-BR.json` (`account.tabs.meus-dados`; saem `account.portal.label`, `portalShell.tabs.info`, `tabsShort.info`, `portalInfo.title/label/mobileTitle/account/accountReduced`; `portalOwn.label` e `portalCard.label` = "Meus Dados"; `imageUseHint` = "Minha conta › Meus dados"), comentários de `mocks/handlers.ts` e `NotificationsTab.tsx` — prova: `npm run lint` → limpo; `npx vitest run src/i18n src/mocks` → passou. "Minhas informações" não aparece mais em `pt-BR.json`.
- T5 — `PortalTermPage.test.tsx`, `PortalStates.test.tsx`, `src/test/routePattern.test.ts` (7 abas do portal em vez de 8); `PortalAgendaPage.test` e os `mocks/*.msw.test` não citavam o endereço; `e2e/portal-barra.spec.ts` (sem a aba "Eu") — prova: `npx vitest run src/test src/routes.test.ts src/features/account src/features/portal` → só 1 falha, instável (ver Desvios).
- T6 — `e2e/portal-minhas-informacoes.spec.ts` abre `/conta?aba=meus-dados` (360 e 1024 px, claro e escuro, axe, sem rolagem horizontal), confere `aba` preservada ao trocar de aluno, sem cartão "Conta e Privacidade", e novo caso do redirecionamento com `?aluno=` — prova: `npm run e2e -- e2e/portal-minhas-informacoes.spec.ts` → 8 passed; `npm run e2e -- e2e/portal-barra.spec.ts` → 3 passed. Segue o padrão de rotas e telas (RNF-56): `shell.test`, `noInternalAnchors.test`, `routePattern.test` verdes e e2e da aba dentro da moldura do portal.
- T7 — prova: `npx vitest run src/test` → passou (inclui `shell`, `noInternalAnchors`, `routePattern`, `baseComponentClasses`, telasCanvas, tokens).
- T8 — `visual/casos.ts` (rotas de `portal-celular-topo`, `portal-informacoes`, `portal-informacoes-aviso`, `portal-revogar-imagem`, `portal-editar-contato`, `portal-reduzido-info` para `/conta?aba=meus-dados`) e `visual/telas.visual.ts` (passo `informacoesCanvas` volta pelo endereço novo) — prova: `npm run test:visual:docker -- --update-snapshots -g "portal-informacoes|portal-editar-contato|portal-revogar-imagem|portal-reduzido-info|portal-celular-topo" --workers=2`, e depois a conferência sem `--update-snapshots` das mesmas → 24 passed. As demais telas do portal e `conta-aluno*` mudaram só pela barra (aba "Minhas informações"/"Eu" removida) e pela aba Meus dados na Minha conta, regeradas com `--update-snapshots=changed` e conferidas a olho em `portal-informacoes-1440-claro`, `conta-aluno-perfil-390-claro` e `portal-reduzido-390-claro`.
- T9 — conferência R1 a R15 na aba Meus dados (sem mudar o conteúdo das seções, só a moldura e o título): título "Minha Conta" único (R1/R2), estados carregando, erro, sem permissão e vazio cobertos em `MyDataTab.test.tsx` (R3), 360 px e 1024 px sem rolagem horizontal e axe nos dois temas no e2e e nos testes, textos só em pt-BR, ações no mesmo lugar de antes, sem cartão duplicado de Minha conta (R6). Sem desvio.

Testes do item: `npx vitest run src/features/account src/features/portal src/test src/routes.test.ts src/i18n src/mocks` → passou, salvo `DeleteAccountCard.test` "sem permissão: 403", instável sob carga (falhou 2 vezes dentro da suíte, passou 14/14 duas vezes isolado; não toca em nada do item). `npm run lint` e `npm run typecheck` limpos. E2e: 8 + 3 passed. Visual: 24 passed nas telas do item.
Regressão: não roda na construção (regra "Quem roda o quê").
Referências visuais: 142 arquivos em `frontend/visual/referencias`: as 24 das telas do item (`portal-celular-topo`, `portal-informacoes`, `portal-informacoes-aviso`, `portal-revogar-imagem`, `portal-editar-contato`, `portal-reduzido-info`) mais as que mostram a barra do portal ou a Minha conta do Aluno (`conta-aluno*`, `portal-agenda`, `portal-aluno`, `portal-avisos`, `portal-aviso-aberto`, `portal-cartao*`, `portal-carteirinha*`, `portal-celular-abas`, `portal-confirmar-modalidade`, `portal-familia`, `portal-financeiro`, `portal-inicio-*`, `portal-menu-avatar`, `portal-pagamento*`, `portal-pedido*`, `portal-pedidos`, `portal-pix*`, `portal-reduzido`, `portal-responsavel`, `portal-termo*`). Motivo: exceção 2 do "Escopo das telas" (a barra do portal perde uma aba, listado em "Telas que este item pode mudar").
Desvios:
- `LinkRow` (`PortalMenuRows.tsx`) saiu junto, por ficar sem uso depois de D5.
- `portalOwn.label` e `portalCard.label` (rótulo acima do título de Pedidos e Carteirinha) viraram "Meus Dados"; o rótulo de Minha conta do portal saiu (era "Minhas Informações", e ficaria repetindo o título).
- Os casos visuais falharam por tempo (30 s) sob carga de outros agentes no Docker; rodados de novo com `--timeout=120000` e `--workers=1` ou 2. Um container de prova meu ficou vivo ao estourar o limite do comando e foi removido pelo nome (`frosty_bose`).
- `npm ci` rodou na worktree (sem `node_modules`).
Não é do item: nada.

## Verificação

### Rodada 1 — OK — 2026-12-22, estado 838c6da0c8987ff50ad8d95918d784566e32f60c

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `AccountPage.test.tsx` (Aluno com cinco abas, `?aba=meus-dados`) e e2e verdes |
| CA2 | PASSOU | `AccountPage.test.tsx` (Professor sem a aba, cai em Perfil) |
| CA3 | PASSOU | e2e "o endereço antigo leva a Meus dados e mantém o aluno" (360 e 1024 px) + `routes.test.ts` |
| CA4 | PASSOU | `routes.test.ts` |
| CA5 | PASSOU | `routes.test.ts`, `PortalShell.test.tsx`, e2e `portal-barra.spec.ts` (3 passed) |
| CA6 | PASSOU | `MyDataTab.test.tsx` e e2e (troca de aluno mantém `aba`) |
| CA7 | PASSOU | `MyDataTab.test.tsx`, `PortalStates.test.tsx` (31 passed isolado, 3 vezes) |
| CA8 | PASSOU | `MyDataTab.test.tsx` e e2e do reduzido |
| CA9 | PASSOU | e2e 8 passed: 360 e 1024 px, claro e escuro, axe, sem rolagem horizontal |
| CA10 | PASSOU | `MyDataTab.test.tsx`; diff sem `PortalAccountCard` nem `LinkRow` para `/conta` |
| CA11 | PASSOU | `PortalCardPage.test`, `PortalRequestsPage.test`, `AccountPage.test`; "Minhas informações" ausente de `pt-BR.json` |
| CA12 | PASSOU | `npm test` inclui `shell`, `noInternalAnchors`, `routePattern`; e2e dentro da moldura |
| CA13 | PASSOU | visual sem `--update-snapshots`: 52 passed (`portal-informacoes*`, `portal-editar-contato`, `portal-revogar-imagem`, `portal-reduzido-info`, `portal-celular-topo`, `conta-aluno*`); 14 arquivos de referência no `--stat` além das 142 listadas só mudam pela barra, conforme exceção 2 |

Comandos: `npm run lint` limpo; `npm run typecheck` limpo; `npm run build` ok; `npm test` → 4470 passed, 2 failed (instáveis, abaixo); `npm run e2e -- e2e/portal-minhas-informacoes.spec.ts e2e/portal-barra.spec.ts` → 11 passed; `npm run test:visual:docker -- -g "<telas do item>" --workers=2` → 52 passed. Back-end e OpenAPI não mudam: não rodou (fora do lado tocado).
Instáveis: `DeleteAccountCard.test` "sem permissão: 403" e `PortalStates.test` "/conta?aba=meus-dados > sem permissão no 403" falharam na suíte inteira sob carga; isolados com `--maxWorkers=2`, 3 execuções cada, passaram 3 de 3 (14/14 e 31/31). O primeiro já estava registrado na construção. O segundo é do item: a recomendação é o maestro registrar na issue de instabilidade (#724) se ainda existir.
Achados:
- sugestão, código, `MyDataTab`/`PortalStates` — o teste de 403 do item estourou o tempo sob carga da suíte inteira; considerar `findBy` com timeout maior só se voltar a falhar no CI.

## Entrega

- O que muda: a aba "Minhas informações" do portal vira a aba **Meus dados** de Minha conta (`/conta?aba=meus-dados`), para Aluno e Responsável, no portal completo e no reduzido. A barra do portal perde "Minhas informações" (RF-POR-01); Minha conta se abre pelo menu do avatar (RF-ACE-10). O endereço antigo `/portal/minhas-informacoes` redireciona para a aba, mantendo `?aluno=`. Sai o cartão "Minha conta" e o atalho de Meus dados que linkavam para a própria página.
- Verificação: rodada 1 `OK` (estado `838c6da0`), com CA1 a CA13 passando. Lint, typecheck, build, e2e do item (11 passed) e visual das telas do item (52 passed, sem `--update-snapshots`).
- Decisões que o revisor precisa saber: D1 (aba só para Aluno e Responsável), D3 (sai da barra), D5 (cartão e atalho saem), D6 (Voltar do celular leva ao Início). Detalhes em "Decisões".
- Limitações: a lista de RF-POR-07 que repete "Minha conta" dentro da aba não foi repetida (ver D5). Testes instáveis já anotados na verificação (`DeleteAccountCard.test` 403 e `PortalStates.test` 403 sob carga); o teste de 403 do item fica no CI como prova.
- Regressão local: a verificação rodou `npm test` (4470 passed, 2 instáveis isolados passaram) e o visual do item; back-end e OpenAPI não mudaram.
