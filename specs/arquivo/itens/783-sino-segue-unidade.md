# 783 — RN-NOT-08 · Sino segue a unidade escolhida no topo

Origem: issue #783 (Sprint 10.5); RN-NOT-08 e RF-NOT-01 em `docs/especificacao/13-comunicacao-e-notificacoes.md`, RNF-58 em `00-visao-geral.md`; decisões de 28/11/2026 em `docs/auditoria/decisoes-canvas.md` (#781). Depois da #782 (feita), antes da #645. Branch: `item/783-sino-segue-unidade`.
Tempos: especificar 2 min · construir 62 min (2 rodadas) · verificar 54 min (regressão 50) (2 rodadas) · entregar 4 min

## 1. Objetivo

A lista e o contador do sino passam a seguir o seletor de unidade do topo. Com uma unidade escolhida, mostram só as notificações dela e as da organização (sem unidade). Em "Todas as unidades" (Coordenador), mostram todas, e cada item traz o nome da unidade. Trocar a unidade relê o contador na hora. O servidor recebe a unidade escolhida e recusa a que está fora do alcance do vínculo.

Fora do item: mudar `read-all` (continua marcando todas as do vínculo, D4), `read` de uma, preferências, retenção, destinatários de `publish`.

## 2. Requisitos

- **R1 (RN-NOT-08).** `GET /notifications` e `GET /notifications/unread-count` aceitam `unitId` (opcional). Com `unitId`, só entram as notificações com `unit_id = unitId` ou `unit_id` nulo; `unreadCount` conta o mesmo conjunto da lista.
- **R2 (RN-NOT-08).** Sem `unitId`, o resultado é o de hoje (todas as do vínculo, nos 30 dias): é o "Todas as unidades".
- **R3 (RN-NOT-08).** `unitId` fora do alcance do vínculo: o Administrador ou o Professor com unidade que não está nas dele recebe 403; unidade de outra organização ou inexistente: 404 (não revela existência). O Coordenador alcança todas as unidades da organização.
- **R4.** Cada item da lista traz `unitId` e `unitName` (nulos na notificação da organização), para a tela mostrar a unidade.
- **R5 (RN-NOT-08, RNF-58).** No front, o sino usa a unidade do seletor do topo: lista e contador pedem `unitId` quando há uma unidade escolhida e não pedem em "Todas as unidades". Trocar a unidade busca o contador de novo e, com o painel aberto, a lista.
- **R6 (RN-NOT-08).** O nome da unidade aparece em cada item só em "Todas as unidades" e só nos itens que têm unidade; com uma unidade escolhida, não aparece.
- **R7.** Contrato (`docs/openapi.yaml`) e MSW com o parâmetro, os campos novos e as recusas. Quatro estados, 360 px, axe nos dois temas, textos em pt-BR, padrão de rotas e telas.

## 3. Critérios de aceite

- **CA1** (R1). IT: Coordenador com notificações da unidade A, da unidade B e da organização (sem unidade). `unitId=A` devolve A e a da organização, e `unreadCount` e `unread-count?unitId=A` batem com a lista; `unitId=B` idem para B. Com `filter=unread` também.
- **CA2** (R2). IT: sem `unitId`, a lista traz as três e o contador conta as três.
- **CA3** (R3). IT: Administrador da unidade A pede `unitId=B` (da mesma organização, fora do alcance) na lista e no contador: 403 nos dois; pede `unitId=A`: 200. Coordenador pede `unitId=B`: 200. `unitId` de unidade de outra organização e uuid inexistente: 404 nos dois. `unitId` malformado: 400. Aluno (portal): 403; sem sessão: 401.
- **CA4** (R1, R3). IT de isolamento: o filtro nunca traz notificação de outro vínculo nem de outra organização, mesmo com o `unitId` certo.
- **CA5** (R4). IT: o item da unidade traz `unitId` e `unitName` da unidade; o da organização traz os dois nulos.
- **CA6** (R7). `OpenApiContractTest` e `ContractRoutesTest` verdes; teste MSW: `unitId` filtra a lista e o contador, `unitId` desconhecido dá 404, e itens trazem `unitName`.
- **CA7** (R5). Teste de tela/hook: com unidade escolhida, o sino pede `/notifications/unread-count?unitId=<id>`; trocar de unidade faz nova consulta e o número muda; em "Todas as unidades", pede sem `unitId`.
- **CA8** (R6). Teste de tela: em "Todas as unidades" cada item com unidade mostra o nome dela e o da organização não mostra; com uma unidade escolhida nenhum item mostra nome.
- **CA9** (R7). Axe nos dois temas e 360 px no painel; `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` verdes; e2e que abre a moldura da gestão com o sino; casos visuais do sino comparados com o canvas e as referências afetadas regeradas (D5).

## 4. Plano técnico

**Banco.** Não muda (`notification.unit_id` já existe, V47). Sem migração.

**Back-end (`backend/src/main/java/br/com/ctcore/notification/`).**
- `Notifications.java`:
  - `Item` ganha `UUID unitId` e `String unitName`.
  - `list(who, filter, unitId)` e `unreadCount(who, unitId)`; `unread(who)` vira `unread(who, unitId)`. Método privado `requireUnit(who, unitId)` (dentro da transação): `unitId == null` não faz nada; senão `select 1 from unit where organization_id = :org and id = :id` (vazio: `ApiStatusException(ErrorCode.NOT_FOUND)`, como em `Announcements.dailyLimit`) e, se `who.role() != Role.COORDINATOR` e `who.units()` não contém o id, `AccessDeniedException`. A ordem é 404 e depois 403, igual ao `dailyLimit`.
  - Trecho de SQL compartilhado `(:unit is null or n.unit_id = :unit or n.unit_id is null)` (com o parâmetro tipado como uuid, `java.sql.Types.OTHER`, como no `publish`) na lista e no contador, para as duas contarem o mesmo conjunto.
  - A consulta da lista traz `n.unit_id` e o nome da unidade (`select u.name from unit u where u.organization_id = n.organization_id and u.id = n.unit_id`); o fuso do grupo continua como está.
- `NotificationController.java`: `@RequestParam(required = false) UUID unitId` nas duas rotas GET (malformado vira 400 pelo tratamento que o projeto já tem para `UUID` em query; conferir na construção); Javadoc da classe.
- `markRead` e `readAll` não mudam.

**Contrato (`docs/openapi.yaml`).** `/notifications` e `/notifications/unread-count`: parâmetro `unitId` (query, uuid, opcional), descrição (RN-NOT-08, 403 fora do alcance, 404 de outra organização ou inexistente) e respostas `400`, `403`, `404`; schema `Notification` ganha `unitId` e `unitName` (nullable, e entram em `required`).

**MSW (`frontend/src/mocks/handlers.ts`, bloco "Notificações", linha ~2048).** `MockNotification` ganha `unitId: string | null`; os cinco itens recebem unidades dos dados do mock (duas unidades de `units`, `ADMIN_UNIT` e outra, e ao menos um da organização, sem unidade), mantendo as datas, os tipos e os ids de hoje (a visual e o `notifications.msw.test.ts` dependem deles). `visibleNotifications(unitId)` filtra pelo `unitId` da consulta; `unitId` que não existe em `units`: 404; Administrador (ou Professor) com unidade diferente de `ADMIN_UNIT`: 403. A resposta traz `unitId` e `unitName`. `unread-count` usa a mesma função. Teste em `frontend/src/mocks/notifications.msw.test.ts`.

**Front-end (`frontend/src/features/notifications/`).**
- `useNotifications.ts`: `AppNotification` ganha `unitId: string | null` e `unitName: string | null`; `useUnreadCount(unitId?)` e `useNotificationPanel(open, unitId?)` passam `?unitId=` (montado com `URLSearchParams`) e entram nas dependências dos efeitos, para a troca de unidade refazer a consulta (no painel, a lista; no contador, `refresh` e o intervalo de 60 s).
- `BellButton.tsx`: lê `useUnitScope()` (de `@/features/units/UnitScopeProvider`; o sino já está dentro do provider, em `ManagementShell`), calcula `unitId = selected && selected !== ALL ? selected : undefined` e `showUnit = selected === ALL`, passa ao contador e ao `NotificationPanel`.
- `NotificationPanel.tsx`: recebe `unitId` e `showUnit`; repassa `unitId` a `useNotificationPanel`; `Row` mostra `n.unitName` numa linha pequena (a mesma classe de texto de apoio da hora, sem cor nem tamanho novos) quando `showUnit && n.unitName`.
- Sem texto novo de interface (o nome da unidade é dado); se a linha precisar de rótulo para leitor de tela, entra em `frontend/src/i18n/pt-BR.json` (`notifications.unitLabel`, "Unidade").
- Testes: `NotificationPanel.test.tsx` (CA7, CA8) e, se preciso, um teste do `BellButton` com o provider simulado, seguindo o jeito dos testes que já usam `useUnitScope`.

**Testes do back-end.** `NotificationsIT`: casos novos `unitFilter`, `unitScopeRefused` e ajuste dos que montam `Item` (ver helper `insert`, que hoje não recebe unidade: ganha o parâmetro `unitId`). `NotificationsTest` não muda.

**Teste visual.** Caso `notificacoes` em `frontend/visual/casos.ts` (perfil `ana`, abre o sino): se o perfil abrir em "Todas as unidades", a referência ganha o nome da unidade nos itens (mudança pedida). Capturas do painel em `.capturas/783/` (1440 e 390 px, pt-BR, com o canvas `Notificacoes`), `npm run visual:canvas`, e regerar só as referências do sino (`-g "notificacoes"`) se mudarem.

**Segurança e isolamento.** O filtro de unidade soma-se ao de `organization_id` e `link_id` e à RLS; o alcance é conferido no servidor (R3); 404 igual para inexistente e de outra organização; o front só passa o que o seletor mostra, nunca é a barreira.

**Reuso.** `UnitScopeProvider`/`useUnitScope`/`ALL`, o padrão de `Announcements.dailyLimit` para 404 e 403, `ApiStatusException`, helpers do `NotificationsIT`. Dependência nova: nenhuma.

**Riscos.** (1) Testes e visual que montam `AppNotification` sem `unitId`/`unitName` (tipo) e a referência do sino; (2) o Coordenador com "receber tudo" passa a ver, por unidade, só o que é dela e da organização, como pede a regra; (3) com a unidade ainda carregando (`selected` nulo), a primeira consulta sai sem `unitId` e repete quando a unidade chega (custa uma chamada, aceito).

## 5. Tarefas

- [x] T1: Back-end: `unitId` na lista e no contador, `requireUnit` (404, 403), `unitId` e `unitName` no `Item` e a rota; `NotificationsIT` com `unitFilter` e `unitScopeRefused` — cobre CA1 a CA5 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=NotificationsIT -Djacoco.skip=true`.
- [x] T2: Contrato e MSW: `docs/openapi.yaml` e `handlers.ts` com o parâmetro e os campos; `notifications.msw.test.ts` — cobre CA6 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` e, em `frontend/`, `npx vitest run src/mocks`.
- [x] T3: Front-end: `useNotifications.ts`, `BellButton.tsx`, `NotificationPanel.tsx` (e `pt-BR.json` se houver rótulo) com os testes — cobre CA7 e CA8 — prova: em `frontend/`, `npx vitest run src/features/notifications`.
- [x] T4: Visual e padrão de rotas: capturas em `.capturas/783/` (1440 e 390 px, pt-BR), `npm run visual:canvas`, regeração só das referências do sino que mudarem, e conferência de `shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts`, `telasCanvas` e `tokens` — cobre CA9 — prova: `npm run test:visual:docker -- --update-snapshots -g "notificacoes"` (só se mudar) e `npx vitest run shell.test.ts noInternalAnchors.test.ts routePattern.test.ts telasCanvas tokens`.
- [x] T5: `lint` e `typecheck` do front-end e `compile` do back-end — prova: em `frontend/`, `npm run lint && npm run typecheck`, e `./backend/mvnw -f backend/pom.xml compile`.

## 6. Decisões

- **D1.** Parâmetro `unitId` opcional nas duas rotas GET; ausente significa todas as unidades. Motivo: segue o padrão das rotas que já recebem a unidade do seletor (comunicados, cobranças) e mantém o contrato compatível. Alternativa: `unitId=all`, descartada por inventar valor especial.
- **D2 (muda o comportamento).** Fora do alcance: 403 para Administrador e Professor, 404 para unidade de outra organização ou inexistente, nessa ordem de checagem (404 primeiro). Motivo: igual a `Announcements.dailyLimit` e ao que a regra pede ("recusada pelo servidor"). Alternativa: lista vazia, usada em outras rotas, descartada porque a issue pede recusa.
- **D3.** Quem pede "Todas as unidades" no front é o Coordenador (`selected === ALL`); o Administrador de uma unidade sempre manda `unitId`. O servidor não exige que "sem `unitId`" seja só do Coordenador: sem o parâmetro vale o alcance do vínculo, que só tem notificações das unidades dele e da organização (já garantido pela escolha dos destinatários em `publish`). Motivo: não quebrar chamadas atuais. Suposição: se um Administrador perder uma unidade, notificações antigas dela ainda aparecem sem `unitId`; aceito, pois a retenção é de 30 dias.
- **D4.** `read-all` ("Marcar todas como lidas") segue marcando todas as do vínculo, não só as da unidade escolhida. Motivo: a issue não o inclui e a regra fala só de lista e contador. Risco: o contador de uma unidade vai a zero e o das outras também, o que é coerente com "todas". Alternativa (marcar só a unidade) vira item novo se o dono pedir.
- **D5.** Referência do sino: regerada só se a comparação mostrar o nome da unidade nos itens (mudança pedida por R6); sem mudança visual, nenhuma é regerada. Conferência do visual no CI (AGENTS, "Canvas e decisões do dono").
- **D6.** O nome da unidade vem do servidor (`unitName`), não do seletor do front. Motivo: o item já traz o `unitId` e o nome é dado do servidor; vale também para unidade inativa que saiu do seletor. Alternativa: cruzar `unitId` com `useUnitScope().units`, descartada porque falha para unidade que não está na lista.

## Construção

- T1 — arquivos: `backend/.../notification/Notifications.java`, `NotificationController.java`, `NotificationsIT.java` — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=NotificationsIT -Djacoco.skip=true` → 11 testes, 0 falhas (inclui `unitFilter` e `unitScopeRefused`; `unitId` malformado dá 400 sem tratamento novo).
- T2 — arquivos: `docs/openapi.yaml`, `frontend/src/mocks/handlers.ts`, `frontend/src/mocks/notifications.msw.test.ts` — prova: `OpenApiContractTest,ContractRoutesTest` → 7 testes verdes; `npx vitest run src/mocks` → verde (o teste do formato do contrato já exigia `unitId`/`unitName` e passa).
- T3 — arquivos: `useNotifications.ts`, `BellButton.tsx`, `NotificationPanel.tsx`, `NotificationPanel.test.tsx`, `pt-BR.json` (`notifications.unitLabel`) — prova: `npx vitest run src/features/notifications` → 14 testes verdes (CA7 e CA8 no teste novo).
- T4 — arquivos: `frontend/e2e/sino-unidade.spec.ts` (e2e com a moldura e o sino), referências visuais regeradas — prova: `npx vitest run src/mocks src/features/notifications shell.test.ts noInternalAnchors.test.ts routePattern.test.ts telasCanvas tokens` → 71 arquivos, 998 testes verdes; `npm run e2e -- sino-unidade` → passou; `npm run visual:canvas` → 164 comparadas, 0 reprovadas (notificacoes 1440: 4,2% contra o limite de 15%).
- T5 — `npm run lint`, `npm run typecheck` → limpos; `mvnw compile` → ok.

Testes do item: os acima, todos verdes. Regressão não rodou aqui (é da verificação).
Desvios:
- O e2e abre em uma só unidade ("Unidade Centro" no topo) e confere o filtro por unidade (sem o nome da unidade); o nome em "Todas as unidades" é coberto no teste de tela (CA8) e no visual.
- O mock de envio de comprovante do portal (`handlers.ts`) passou a gravar `unitId` da cobrança na notificação.
Referências visuais: `notificacoes-*` (4: mudança pedida por R6, nome da unidade nos itens) e 28 de telas do Administrador (`moldura-administrador`, `cobrancas-recebimentos`, `cobrancas-previa`, `configuracoes`, `configuracoes-textos`, `configuracoes-modalidades-administrador`, `conta-notificacoes`, cada uma em 1440/390 x claro/escuro): só mudou o número do contador do sino (de 4 para 2, 34 a 36 pixels), porque o Administrador da Unidade Centro agora conta só a unidade dele e as da organização (R5). Diferença conferida nas imagens; regerado com `test:visual:docker -- --update-snapshots`. Causa: o próprio item (exceção 2 do "Escopo das telas": o sino é da moldura).
Capturas para o canvas: `.capturas/783/notificacoes-{1440,390}-{sistema,canvas}.png`. Comparação com o canvas: ~8 min.
Não é do item: nenhum.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-11-30, estado 51c18ccd23c3b2fca07036d9907ee20db360c84d

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `NotificationsIT.unitFilter` (11 testes, 0 falhas) |
| CA2 | PASSOU | `unitFilter`, bloco sem `unitId` (4 itens, 3 não lidas) |
| CA3 | PASSOU | `unitScopeRefused`: 403, 200, 404, 400, 403 do Aluno, 401 nas duas rotas |
| CA4 | PASSOU | `unitScopeRefused`: contagem 1 do próprio vínculo com colega e outra organização com dados |
| CA5 | PASSOU | `unitFilter`: unitId/unitName preenchidos e nulos |
| CA6 | PASSOU | `npm test` (284 arquivos, 3216 testes) inclui `notifications.msw.test.ts`; `mvnw test` 161 verdes (inclui OpenApiContractTest e ContractRoutesTest) |
| CA7 | PASSOU | `NotificationPanel.test.tsx` (pede `?unitId=`, troca de unidade, sem `unitId` em Todas) |
| CA8 | PASSOU | mesmo teste: nome só em Todas e só nos itens com unidade |
| CA9 | NÃO PASSOU | axe, shell/noInternalAnchors/routePattern, e2e e capturas OK; mas o visual das telas afetadas pela moldura reprova em 32 referências (achado 1) |

Comandos:
- `npm run lint`, `typecheck`, `build`: verdes. `npm test`: 284 arquivos, 3216 testes verdes.
- `mvnw test`: 161 verdes. `mvnw verify -Dit.test=NotificationsIT -Djacoco.skip=true`: 11 verdes.
- `npm run e2e -- sino-unidade`: 1 passou.
- `npm run test:visual:docker -- -g "notificacoes|moldura-administrador|cobrancas-recebimentos|cobrancas-previa|configuracoes|conta-notificacoes" --workers=2`: 96 passaram, 32 falharam (todos `configuracoes-unidade*`, 8 casos x 1440/390 x claro/escuro; 35 pixels cada). A imagem de diferença de `configuracoes-unidade-1440-claro` mostra só o selo do contador do sino (4 para 2); mesma causa dos 28 já regerados.
- Capturas `.capturas/783/notificacoes-{1440,390}-{sistema,canvas}.png` existem; a de 1440 conferida: painel com nome da unidade em Todas as unidades, estrutura igual ao padrão do canvas (o canvas não tem o nome da unidade, mudança pedida por R6).

Achados:
- obrigatório, código, `frontend/visual/referencias/configuracoes-unidade{,-pagamentos,-pagamentos-desconectado,-lembretes,-lembretes-desligado,-links,-professor,-modalidades-recusa}-{1440,390}-{claro,escuro}.png` — esperado: referências regeradas junto com as outras da moldura (exceção 2 do "Escopo das telas": o selo do sino muda para quem usa o perfil Administrador); observado: 32 referências antigas, o `test:visual:docker` sem `--update-snapshots` reprova com 35 pixels de diferença (só o selo do sino); o CI (job `visual`) reprovaria; corrigir: rodar `npm run test:visual:docker -- --update-snapshots -g "configuracoes-unidade"`, conferir que só o selo muda e atualizar a lista de referências do arquivo do item (hoje diz 28 de 7 telas; faltaram os casos `configuracoes-unidade*`). Rodar de novo a suíte visual inteira localmente não é exigido (é do CI), mas procurar outros casos de moldura com o mesmo perfil.
- sugestão, código, `backend/.../notification/Notifications.java`, consulta da lista — há um `+ ""` solto depois de `UNIT_FILTER`; pode sair.

Instáveis: nenhum.

### Correção da rodada 1
- achado 1 (32 referências `configuracoes-unidade*`) — regeradas com `npm run test:visual:docker -- --update-snapshots -g "configuracoes-unidade" --workers=2` → 48 passaram, 32 arquivos alterados. Procurei outros casos da moldura rodando a suíte visual inteira sem `--update-snapshots` (688 passaram, 16 falharam: `planos`, `beneficios`, `beneficio-conceder`, `beneficio-substituir` e `beneficio-encerrar`, perfil Administrador, 24 a 35 pixels cada, só o selo do sino); regeradas com `-g "(planos|beneficios|beneficio-conceder|beneficio-substituir|beneficio-encerrar) (1440|390)"` → 20 passaram, 16 arquivos alterados. Causa: produto (o selo do sino da moldura, exceção 2 do "Escopo das telas").
- sugestão (`+ ""` solto em `Notifications.java`) — removido; `NotificationsIT` → 11 testes, 0 falhas.
Referências visuais (além das da construção): `configuracoes-unidade{,-pagamentos,-pagamentos-desconectado,-lembretes,-lembretes-desligado,-links,-professor,-modalidades-recusa}-{1440,390}-{claro,escuro}` (32) e `planos`, `beneficios`, `beneficio-conceder`, `beneficio-substituir`, `beneficio-encerrar` (16, 1440/390 x claro/escuro). Total regerado no item: 4 do sino (mudança pedida por R6) e 76 da moldura (selo do sino 4 para 2).

### Rodada 2 — OK — 2026-11-30, estado 46d0ef3ff64553e154facd63a25e1e8fb33f029d

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA5 | PASSOU | `NotificationsIT` 11 testes, 0 falhas |
| CA6 | PASSOU | `mvnw test` 161 verdes; `npm test` inclui `notifications.msw.test.ts` (verde) |
| CA7, CA8 | PASSOU | `NotificationPanel.test.tsx` verde no `npm test` (mantido da rodada 1) |
| CA9 | PASSOU | e2e `sino-unidade` passou; visual dos casos do sino e das telas de moldura: 148 passaram, 0 falharam; achado 1 da rodada 1 resolvido; capturas do canvas conferidas na rodada 1 |

Comandos: `lint`, `typecheck`, `build` verdes; `npm test` 283 de 284 arquivos (a falha é do `chargePreview.msw.test.ts`, ver abaixo); `mvnw test` 161 verdes; `mvnw verify -Dit.test=NotificationsIT -Djacoco.skip=true` 11 verdes; `npm run e2e -- sino-unidade` 1 passou; `test:visual:docker -g "notificacoes|moldura-administrador|cobrancas-recebimentos|cobrancas-previa|configuracoes|conta-notificacoes|planos|beneficio" --workers=2` 148 passaram.
Diff desde a rodada 1: só as 48 referências regeradas, a remoção do `+ ""` em `Notifications.java` e o texto do arquivo do item.
Achados: nenhum.

Falha da base (não é do item): `src/mocks/chargePreview.msw.test.ts` ("trocar vencimento") falhou 4 de 4 execuções (1 na suíte, 3 isoladas) com `days[0]` indefinido. O arquivo e o mock de cobranças não fazem parte do item, e na rodada 1 passou; a causa provável é a data (a rodada rodou depois da meia-noite UTC de 01/12, último dia do mês, e o teste lê o relógio, regra de "Testes e relógio", #693). O maestro abre ou comenta a issue técnica.
Instáveis: nenhum.

## Entrega

- **O que muda:** o sino da moldura conta e lista só as notificações da unidade escolhida no topo (e as da organização, RN-NOT-08); com "Todas as unidades" conta tudo e os itens mostram o nome da unidade. Contrato (`unitId` no filtro, `unitId`/`unitName` nos itens), MSW, painel e e2e `sino-unidade`.
- **Verificação:** rodada 2 `OK` (estado `46d0ef3f`). Visual do CI por caso: não conferido localmente pela entrega (só o CI roda a suíte inteira).
- **Decisões:** o selo do sino da moldura muda de 4 para 2 nas referências das telas do Administrador da Unidade Centro (exceção 2 do "Escopo das telas"; 76 referências da moldura regeradas e conferidas na rodada 1). O nome da unidade em "Todas as unidades" é mudança pedida por R6 (o canvas não tem o campo).
- **Limitações:** nenhuma no escopo do item.
- **Falha da base, não do item:** `src/mocks/chargePreview.msw.test.ts` ("trocar vencimento") falhou na suíte da rodada 2 (data do fim do mês, ver "Verificação"). Não é causado por este PR; a issue técnica de instabilidade é aberta pelo maestro.
- **Regressão local:** não rodou nesta entrega (a `dev` não avançou desde o estado verificado; o CI do PR roda a regressão completa).
- **Base:** `dev` sem commits novos; sem conflito.
