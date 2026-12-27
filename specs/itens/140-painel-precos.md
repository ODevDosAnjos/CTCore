# 140 · RF-PNL-06 · Painel: preços da assinatura

Origem: issue #140 (marco Atualizações · Funcionalidades, `liberada`, `módulo: painel`, `módulo: assinatura`); regras RF-PNL-06 e RN-PNL-06 (`17`), RN-ASS-14, RN-ASS-20 e RN-ASS-24 (`16`). Branch: `item/140-painel-precos-cupons`.
Tempos: especificar 2 · construir 41 · verificar 14 (regressão 11) · entregar 3 (1 rodada)

## 1. Objetivo

O Dono da plataforma vê o preço em vigor (base e vaga de Administrador), programa o próximo com data de início e aviso de 30 dias e cancela um programado por engano, sem alterar o banco à mão (RN-SUP-05). A tabela `subscription_price`, a escolha do preço na fatura e o aviso de reajuste já existem (`Prices`, issue 127).

Fora do escopo: cupons (RF-PNL-12, já entregue na #1011, apesar do nome da branch), desconto pelo painel (RF-PNL-04), editar preço programado, preços fixos do texto do site público (`frontend/src/site/textos.pt-BR.json`), aviso a organização aberta depois do anúncio.

## 2. Requisitos

- R1: só o Dono (com duas etapas) consulta, programa e cancela preço; o item de menu só aparece para o Dono (RF-PNL-06, `17`).
- R2: a tela mostra o preço em vigor e, se houver, o programado, cada um com base, vaga e data de início (RF-PNL-06).
- R3: programar exige base maior que zero, vaga zero ou mais, ambas até R$ 10.000,00, e início a 30 dias ou mais de hoje, no fuso de Brasília (RN-PNL-06, D1).
- R4: existe no máximo um preço programado; com um na fila, programar outro é recusado (D2).
- R5: programar avisa os Coordenadores de cada organização com assinatura, no sistema e por e-mail, com data e valores (RN-PNL-06, RN-ASS-14).
- R6: preço programado, antes de começar, pode ser cancelado; os Coordenadores são avisados e o preço em vigor continua (D3).
- R7: a fatura e a previsão usam o preço vigente na data; o preço programado não vale antes do início (RN-ASS-20).
- R8: o valor da vaga mostrado nas telas da gestão é o da tabela de preços vigente hoje, não o da configuração do servidor (RN-ASS-20, D4).
- R9: programar e cancelar gravam auditoria da plataforma e a de cada organização com assinatura (RF-PNL-06).
- R10: tela com os quatro estados, a partir de 360 px, axe nos dois temas, textos em pt-BR nos arquivos de tradução, dentro da moldura do painel (RNF-56) e sob as regras R1 a R15.

## 3. Critérios de aceite

- CA1 (R1): sem sessão, 401; Suporte, Coordenador, Administrador, Professor, Aluno, Responsável e Dono sem duas etapas, 403 nas três rotas, sem gravar nada. O Suporte não vê "Preços" no menu; abrindo o endereço, vê "sem permissão".
- CA2 (R2): só com o preço inicial, a tela mostra R$ 150,00 e R$ 50,00 como "Preço de lançamento" e nenhum programado; depois do início de um programado, ele aparece como em vigor, com a data.
- CA3 (R3): base 0, vaga negativa, valor acima de R$ 10.000,00 ou início a 29 dias: 400 no campo certo, sem gravar nem avisar. Início a exatos 30 dias e vaga 0 são aceitos.
- CA4 (R4): com um programado, novo POST responde 409 e nada muda; duas programações simultâneas deixam um só; a tela esconde "Programar novo preço".
- CA5 (R5): após programar, cada organização com assinatura tem uma notificação `SUBSCRIPTION_PRICE_CHANGE` para o Coordenador e um e-mail na fila com data, base e vaga; organização sem assinatura não recebe.
- CA6 (R6): "Sim, Cancelar" remove o programado, gera a notificação `SUBSCRIPTION_PRICE_CANCELED` e o e-mail com a data cancelada, e a tela volta a oferecer "Programar novo preço". Cancelar preço que já começou responde 409; id inexistente, 404.
- CA7 (R7): com preço programado, fatura gerada na véspera usa o antigo e a gerada no dia do início usa o novo.
- CA8 (R8): `GET /organization/admin-seat-price` devolve a vaga do preço vigente: 5000 hoje e o novo valor a partir do início; o programado não aparece antes.
- CA9 (R9): cada escrita gera uma linha de auditoria sem organização (`subscription.price_scheduled` ou `subscription.price_canceled`, ator `PLATFORM_OWNER`, com os valores e a data) e uma em cada organização com assinatura.
- CA10 (R10): carregando, erro com "Tentar de novo", sem permissão e sem programado (vazio do cartão "Programado"); sem rolagem lateral em 360 px; axe sem violação nos dois temas; a janela valida antes de enviar e mostra o erro do servidor no campo.

## 4. Plano técnico

- Dados: tabela `subscription_price` (V93) não muda; o papel de execução já insere e apaga. Migração nova só para aceitar `SUBSCRIPTION_PRICE_CANCELED` no `notification_type_check` (próximo número livre, hoje `V129__price_canceled_notification.sql`, no molde da `V123`). Sem seed novo.
- API, em `backend/src/main/java/br/com/ctcore/`:
  - a criar `platform/PlatformPrices.java` e `PlatformPricesController.java`, no padrão de `PlatformCoupons` (`staff.requireOwner`, `staff.actor(who)`, `Clock`):
    - `GET /api/v1/platform/prices` → `{current: {baseCents, seatCents, effectiveFrom|null}, scheduled: null | {id, baseCents, seatCents, effectiveFrom, announcedAt}}`; `effectiveFrom` nulo no preço inicial (D5).
    - `POST /api/v1/platform/prices` `{baseCents, seatCents, effectiveFrom}` → 201 `{id}`; 400 por campo (`baseCents`, `seatCents`, `effectiveFrom`); 409 se já há programado.
    - `DELETE /api/v1/platform/prices/{id}` → 204; 404; 409 se já começou.
  - `subscription/Prices.schedule` passa a receber o ator, valida os campos e o teto, grava o preço e a auditoria sem organização numa transação `provision(null, ...)` com `pg_advisory_xact_lock` (R4), e só então percorre as organizações como hoje. Novo `Prices.cancel(actor, id)` com o mesmo desenho (apaga a linha; aviso `SUBSCRIPTION_PRICE_CANCELED`, `emailArgs` = data).
  - `organization/OrganizationController.adminSeatPrice`: `prices.at(Subscriptions.today(clock)).seatCents()` (tornar `today` público se preciso); remover `admin-seat-cents`/`ADMIN_SEAT_CENTS` de `application.yml`.
  - `notification/NotificationType`: `SUBSCRIPTION_PRICE_CANCELED(Audience.COORDINATORS, true)`; textos em `resources/messages.properties`.
  - `docs/openapi.yaml`: três rotas, esquemas, o tipo novo no enum de notificação e a descrição do `admin-seat-price` (linha ~1200).
- Interface, em `frontend/src/`:
  - `routes.ts`: `{ id: "platformPrices", path: "/plataforma/precos", area: "platform" }`; `App.tsx` com `PlatformRoute`; `features/platform/PlatformShell.tsx`: item "Preços" (ícone `Wallet`) só para `OWNER`, com o `activeId`.
  - a criar `features/platform/PlatformPricesPage.tsx`, `PlatformPriceDialog.tsx`, `usePlatformPrices.ts`; `platformWrite.ts` ganha o escopo `price`.
  - Página: `PageHeader` "Plataforma › Preços", ação "Programar novo preço" (só sem programado); `Card` "Em vigor" e `Card` "Programado" (base, vaga, início, "Aviso enviado em dd/mm/aaaa", "Cancelar preço programado" com `ConfirmDialog` "Não"/"Sim, Cancelar"). Janela (`Modal`): `MoneyField` base e vaga, `DateField` com `min` = hoje + 30, e a frase do aviso aos Coordenadores. O canvas `PainelPrecos.dc.html` (faixas por aluno) é histórico e não vale (RN-ASS-03 retirada).
  - `features/notifications/useNotifications.ts` e `notificationActions.ts`: tipo novo (mesmo ícone e destino do reajuste). `i18n/pt-BR.json`: `platform.menu.prices`, `platform.prices.*`, notificação nova.
  - MSW: a criar `mocks/platformPrices.ts` (mesmas regras, com reset) e rotas em `mocks/handlers.ts`; a criar `platformPrices.msw.test.ts`.
- Segurança: autorização no servidor (CA1); nenhum dado pessoal nas respostas.
- Reuso: `Prices`, `Scope`, `Notifications`, `AuditService`, `writePlatform`, `MoneyField`, `DateField`, `ConfirmDialog`, estados de `components/states`.
- Especificação: `docs/especificacao/17-painel-da-plataforma.md`, RF-PNL-06: acrescentar D1, D2, D3 e D5.
- Riscos: o aviso percorre as organizações uma a uma depois de gravar o preço (como hoje); uma falha no meio deixa parte sem aviso e é visível no erro da tela, e o Dono cancela e programa de novo. `subscription_price` não é limpa pelo `truncate` dos ITs: apagar as linhas futuras como em `SubscriptionBase`. O menu do painel muda as referências visuais `plataforma-*`.

**Telas que este item pode mudar.** Nova: Plataforma › Preços (página, janela e confirmação). Só pelo item de menu do `PlatformShell` (referências 1440): todas as `plataforma-*` de `frontend/visual/casos.ts`. A gestão não muda de aparência (CA8 muda só o número quando o preço mudar).

Segue o padrão de rotas e telas (RNF-56): provar com `npm run test:estrutura` e o e2e da tela.

## 5. Tarefas

Etapa 1: servidor

- [x] T1: migração e tipo de notificação, `Prices` (validação, trava, cancelar, auditoria), `PlatformPrices` e controller, OpenAPI, especificação e a criar `identity/PlatformPricesIT.java`; ajustar a chamada em `SubscriptionBillingIT`. CA1 a CA7, CA9. Prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='PlatformPricesIT,SubscriptionBillingIT' -Djacoco.skip=true` e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`.
- [x] T2: `admin-seat-price` pela tabela de preços, sem a configuração antiga, com o caso no `PlatformPricesIT`. CA8. Prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='PlatformPricesIT,CoordinationTransferKeepUnitsIT' -Djacoco.skip=true`.

Etapa 2: tela

- [x] T3: MSW e seu teste. CA1, CA3, CA4, CA6. Prova (em `frontend/`): `npx vitest run src/mocks/platformPrices.msw.test.ts`.
- [x] T4: rota, menu, página, janela, hook, `platformWrite`, notificação nova, i18n e `PlatformPricesPage.test.tsx` (estados, axe, validação, cancelar, Suporte sem menu), mais o menu em `PlatformHomePage.test.tsx`. CA1, CA2, CA4, CA6, CA10. Prova: `npx vitest run src/features/platform/PlatformPricesPage.test.tsx src/features/platform/PlatformHomePage.test.tsx` e `npm run test:estrutura`.
- [x] T5: a criar `frontend/e2e/plataforma-precos.spec.ts` (Dono abre Preços na moldura, programa, cancela; 360 px; axe nos dois temas) e a lista do menu em `e2e/plataforma.spec.ts`. CA4, CA6, CA10. Prova: `npm run e2e:full -- plataforma`.
- [x] T6: casos visuais `plataforma-precos` e `plataforma-precos-novo` e regeração das referências `plataforma-*` (menu novo). CA10. Prova: `npm run test:visual:docker -- --update-snapshots -g "plataforma-" --workers=2`, conferindo as imagens.

## 6. Decisões

- D1 (muda o comportamento): teto de R$ 10.000,00 para base e vaga; vaga pode ser zero, base não. Motivo: barra erro de digitação; a issue não dá faixa. Alternativa: sem teto.
- D2 (muda o comportamento): um preço programado por vez. Motivo: é o que o canvas mostra e evita avisos que se contradizem. Alternativa: fila de vários preços.
- D3 (muda o comportamento): o programado pode ser cancelado antes do início, com aviso aos Coordenadores; não se edita (cancelar e programar de novo, com 30 dias). Motivo: sem isso, um valor errado só se corrige no banco (RN-SUP-05). Alternativa: não permitir cancelar.
- D4 (muda o comportamento): o valor da vaga das telas da gestão passa a vir da tabela de preços. Motivo: hoje vem de `ADMIN_SEAT_CENTS` e ficaria diferente da fatura depois de um reajuste. Alternativa: manter a configuração.
- D5: o preço inicial (linha de 01/01/2000 da V93) aparece como "Preço de lançamento", sem data. Alternativa: mostrar 01/01/2000.
- D6: a tela mostra só o em vigor e o programado; o histórico fica na auditoria. Também não mostra quantas organizações foram avisadas. Alternativa: lista de preços anteriores.
- D7: sem etiqueta `sozinho`, como na #1011 (o menu que muda é o do `PlatformShell`).
- Suposição: o aviso vale para quem tem assinatura no momento do anúncio; organização aberta depois vê o preço do dia no cadastro e o próximo valor na previsão da fatura. Se o dono quiser avisá-la, muda a ativação do cadastro (outro item).

## Construção

- T1 — arquivos: `V129__price_canceled_notification.sql`, `Prices`, `PlatformPrices`, `PlatformPricesController`, `NotificationType`, `messages.properties`, `docs/openapi.yaml`, `docs/especificacao/17-painel-da-plataforma.md`, `PlatformPricesIT` (novo), `SubscriptionBillingIT` — prova: `mvnw verify -Dit.test='PlatformPricesIT,SubscriptionBillingIT,CoordinationTransferKeepUnitsIT' -Djacoco.skip=true` → SubscriptionBillingIT 13/13, CoordinationTransferKeepUnitsIT 5/5; PlatformPricesIT 5/5 depois de acertar o próprio teste; `mvnw test -Dtest='OpenApiContractTest,ContractRoutesTest,*Notification*Test'` → BUILD SUCCESS
- T2 — arquivos: `OrganizationController`, `Subscriptions.today` (público), `application.yml`, `CoordinationTransferKeepUnitsIT` — prova: mesma execução acima; caso CA8 em `PlatformPricesIT.readAndStart` → passou
- T3 — arquivos: `mocks/platformPrices.ts`, `mocks/platformPrices.msw.test.ts`, `mocks/handlers.ts` — prova: `npx vitest run` do teste → passou
- T4 — arquivos: `routes.ts`, `App.tsx`, `PlatformShell`, `PlatformPricesPage`, `PlatformPriceDialog`, `usePlatformPrices`, `platformWrite`, `useNotifications`, `notificationActions`, `pt-BR.json`, `PlatformPricesPage.test.tsx`, `PlatformHomePage.test.tsx`, `routes.test.ts`, `routePattern.test.ts` — prova: `npx vitest run src/features/platform src/features/notifications src/mocks/platform` → 126/126; `npm run test:estrutura` → 997/997
- T5 — arquivos: `e2e/plataforma-precos.spec.ts`, `e2e/plataforma.spec.ts` — prova: `npm run e2e:full -- plataforma` → 15 passaram e 1 falhou (seletor do spec novo casava dois textos); corrigido, `npm run e2e:full -- plataforma-precos` → 3/3
- T6 — arquivos: `visual/casos.ts` e referências — prova: `npm run test:visual:docker -- --update-snapshots -g "plataforma-" --workers=2` → 68/68; imagens conferidas por amostra (preços 1440 claro, janela 390 escuro, ficha da organização 1440 escuro)

Testes do item: os acima; `npm run lint` e `npm run typecheck` → verdes.
Regressão: não roda nesta fase.
Desvios: `Prices.scheduled`/`currentSince` ficam em `Prices` e `PlatformPrices` só confere o Dono; o caso de construtor com valor 7000 saiu do `CoordinationTransferKeepUnitsIT` (a configuração deixou de existir); `routes.test.ts` e `routePattern.test.ts` ganharam o tipo de notificação novo; um `npx vitest related` puxou quase a suíte inteira (arquivos importados pelo `App`) e foi encerrado, trocado pelas pastas do item. Commits das etapas 1 e 2 feitos no branch, sem push (AGENTS.md, "Item é uma issue só").
Referências visuais: novas `plataforma-precos-*` e `plataforma-precos-novo-*` (1440 e 390, claro e escuro); regeradas as 1440 das demais `plataforma-*`, pelo item "Preços" no menu.
Arquivos contáveis: 37.

## Verificação

### Rodada 1 — OK — 25/12/2026, estado b7d88ac6890f70ad4486c5d434bd822fdd59a4bd

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `PlatformPricesIT.permission` (401 e 403 nas três rotas, nada gravado); `PlatformPricesPage.test` (Suporte sem menu, "sem permissão") |
| CA2 | PASSOU | `PlatformPricesIT.readAndStart`; `PlatformPricesPage.test` CA2; referência `plataforma-precos` |
| CA3 | PASSOU | `PlatformPricesIT.validation` (400 no campo, sem gravar nem avisar; 30 dias, vaga zero e teto aceitos) |
| CA4 | PASSOU | `PlatformPricesIT.onlyOne` (duas juntas: 201 e 409); `PlatformPricesPage.test` (botão some); e2e `plataforma-precos` |
| CA5 | PASSOU | `PlatformPricesIT.noticeCancelAudit` (notificação e e-mail com data e valores; sem assinatura não recebe) |
| CA6 | PASSOU | `PlatformPricesIT.noticeCancelAudit` (cancela, avisa, 409 e 404); teste da página e e2e com "Sim, Cancelar" |
| CA7 | PASSOU | `SubscriptionBillingIT.priceChange` (fatura antes do início 20000, no dia do início 26000) |
| CA8 | PASSOU | `PlatformPricesIT.readAndStart` (5000 antes, 6000 no início); `CoordinationTransferKeepUnitsIT` |
| CA9 | PASSOU | `PlatformPricesIT.noticeCancelAudit` (auditoria sem organização e por organização, ator `PLATFORM_OWNER`) |
| CA10 | PASSOU | testes da página (vazio, erro, sem permissão, validação, erro do servidor no campo, axe); e2e em 360 px e axe nos dois temas; carregando pelo `LoadingState`, lido no código |

Comandos:
- `mvnw test` → 245/245; `verify -Dit.test='PlatformPricesIT,SubscriptionBillingIT,CoordinationTransferKeepUnitsIT' -Djacoco.skip=true` → 23/23
- `npm run lint`, `typecheck`, `build` → verdes; `test:estrutura` → 997/997; `vitest run src/features/platform src/features/notifications src/mocks/platform src/routes.test.ts` → 193/193
- `npm run e2e:full -- plataforma` → 16/16 (inclui `plataforma-precos`, dentro da moldura)
- `npm run test:visual:docker -- -g "plataforma-" --workers=2`, sem atualizar → 68/68 (todos os casos `plataforma-*`, incluindo `plataforma-precos` e `plataforma-precos-novo`, 1440 e 390, claro e escuro)

Segue o padrão de rotas e telas (RNF-56). Regras R1 a R15 conferidas na tela nova: sem violação.

Achados:
- sugestão, código, `subscription/Prices.schedule` — a data de início não tem teto; um ano fora do alcance do PostgreSQL deve dar 500 em vez de 400 no campo (só o Dono alcança; lido no código, não executado).
- sugestão, código, `PlatformPriceDialog.tsx` — a faixa de aviso fica entre o título e o formulário (R5); outras janelas fazem o mesmo, e ela avisa a consequência antes da ação.

## Entrega

- O que muda: o painel da plataforma ganha a tela "Preços" (menu só para o Dono, rota e janela de novo preço). O Dono vê o preço em vigor e o programado, programa um novo (base e vaga, início com 30 dias ou mais), cancela um programado antes do início e tudo grava auditoria; organizações com assinatura são avisadas no anúncio e no cancelamento. Inclui a migração `V129__price_canceled_notification.sql`, o contrato em `docs/openapi.yaml`, o MSW e os casos visuais `plataforma-precos*`.
- Verificação: rodada 1 OK (estado `b7d88ac6`); CA1 a CA10 passaram (ver "Verificação").
- Decisões: o aviso vale para quem tem assinatura no momento do anúncio (suposição da Origem). Cupons ficam fora (já entregues na #1011, como diz o Objetivo).
- Achados de sugestão da verificação (teto de data no PostgreSQL e posição da faixa de aviso na janela) não bloqueiam; ficam registrados na Verificação.
- Base: `origin/dev` trazida com `git merge` antes do push, sem conflito.
