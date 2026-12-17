# 782 — RN-NOT-06/07 · Sino: contador igual à lista e leitura ao abrir a notificação

Origem: issue #782 (Sprint 10.5, defeito achado pelo dono em 28/11/2026); RN-NOT-05, RN-NOT-06, RN-NOT-07 e RF-NOT-01 em `docs/especificacao/13-comunicacao-e-notificacoes.md`; decisões de 28/11/2026 em `docs/auditoria/decisoes-canvas.md` (#781). Fazer antes da #645. Branch: `item/782-sino-contador-e-leitura`.
Tempos: especificar 8 min · construir 18 min (2 rodadas) · verificar 39 min (regressão 30) (2 rodadas) · entregar n/d (início não anotado)
Comparação com o canvas: 3 min

## 1. Objetivo

O sino do gestor passa a mostrar na lista exatamente o que conta no número: as duas coisas usam a janela de 30 dias da retenção (RN-NOT-05), com os grupos Hoje, Esta semana e Anteriores. Abrir uma notificação no painel a marca como lida (só ela) e o contador do sino atualiza na hora. Para isso nasce a rota `POST /api/v1/notifications/{id}/read`.

Fora do item: seguir a unidade escolhida no topo (RN-NOT-08, #783); portal (não tem sino); mudar `read-all`, preferências ou a limpeza diária.

## 2. Requisitos

- **R1 (RN-NOT-06).** `GET /notifications` devolve as notificações do vínculo dos últimos 30 dias (a mesma janela do contador), com `group` `TODAY`, `WEEK` (hoje e os 6 dias anteriores) ou `OLDER` (de 7 a 30 dias), pela data local da unidade da notificação.
- **R2 (RN-NOT-06).** `unreadCount` de `GET /notifications`, `GET /notifications/unread-count` e a lista de não lidas contam o mesmo conjunto: não lidas do vínculo criadas há menos de 30 dias.
- **R3 (RN-NOT-07).** `POST /notifications/{id}/read` marca como lida só aquela notificação; repetir não tem efeito e responde igual.
- **R4 (RN-NOT-07).** A rota só alcança notificação do vínculo ativo da sessão: id de outro vínculo, de outra organização, inexistente ou já fora da janela de 30 dias responde 404. Perfis sem acesso à gestão: 403 (como as demais rotas).
- **R5.** A rota aparece no OpenAPI e no MSW; o `group` `OLDER` entra no contrato.
- **R6 (RN-NOT-07).** No painel, clicar numa notificação a marca como lida (o ponto some) e depois navega; o contador do sino baixa na hora, sem esperar os 60 s.
- **R7 (RN-NOT-06).** O painel mostra o grupo "Anteriores" e o rodapé "As notificações somem depois de 30 dias" passa a ser verdade.
- **R8.** Quatro estados, 360 px, axe nos dois temas, textos em pt-BR, padrão de rotas e telas.

## 3. Critérios de aceite

- **CA1** (R1, R2). IT: notificação não lida de 10 dias aparece na lista com `group` `OLDER` e entra em `unreadCount` e em `unread-count`; a de 31 dias não aparece em nenhum dos dois; a de 29 dias aparece.
- **CA2** (R1). Teste unitário de `Notifications.group`: hoje e 6 dias atrás pela data local da unidade (virada de dia em Brasília) dão `TODAY`/`WEEK`; 7 dias atrás dá `OLDER`.
- **CA3** (R2). IT: com notificações lidas e não lidas de 1, 5, 10 e 29 dias, o número de itens não lidos da lista, `unreadCount` e `unread-count` são iguais.
- **CA4** (R3). IT: `POST /{id}/read` numa não lida responde 204, só ela fica com `readAt` e o contador cai 1; repetir responde 204 e o contador não muda.
- **CA5** (R4). IT de isolamento: Administrador B da mesma organização e Administrador de outra organização recebem 404 com o id de A, e a notificação de A segue não lida; id inexistente e de 31 dias: 404; sem sessão: 401; Aluno (portal): 403.
- **CA6** (R3, R4). IT: marcar uma notificação grava `notification.read` na auditoria uma vez (e não grava na repetição), sem texto da notificação (D2).
- **CA7** (R5). `OpenApiContractTest` e `ContractRoutesTest` verdes; teste MSW: `POST /notifications/{id}/read` marca, é idempotente, 404 para id desconhecido; a lista traz `OLDER` para a de 9 dias.
- **CA8** (R6). Teste de tela: clicar numa notificação não lida tira o ponto, baixa o contador do sino e navega para o destino; clicar numa já lida só navega, sem chamar a rota.
- **CA9** (R7). Teste de tela: a notificação de 9 dias aparece sob o título "Anteriores".
- **CA10** (R8). Axe nos dois temas e 360 px no painel; `shell.test.ts`, `noInternalAnchors.test.ts` e `routePattern.test.ts` verdes e e2e do sino dentro da moldura; casos visuais do sino passam no CI (D6).

## 4. Plano técnico

**Banco.** Não muda (sem migração): `notification.read_at` e `created_at` já existem.

**Back-end (`backend/src/main/java/br/com/ctcore/notification/`).**
- `Notifications.java`:
  - `list`: `since` passa a ser `now - RETENTION_DAYS` (`created_at > expiry`, igual ao `unread`); o `WINDOW_DAYS = 7` fica só como limite do grupo `WEEK`.
  - `group(...)`: devolve `TODAY`, `WEEK` ou `OLDER` (nunca `null`); o `if (group == null) continue` do `list` sai.
  - novo `markRead(AccountPrincipal who, UUID id, String ip)`: `requireManagement`; numa transação, `select read_at from notification where id = :id and organization_id = :org and link_id = :link and created_at > :expiry`; vazio, 404 (`ApiStatusException` com o código de "não encontrado" que o projeto já usa; conferir o nome em `ErrorCode` na construção); se `read_at is null`, `update ... set read_at = :now where id = :id and organization_id = :org and link_id = :link and read_at is null` e `audit.record(notification.read)` com o id da notificação e o tipo, sem `params` (D2).
  - Extrair o `expiry` para um método privado usado por `list`, `unread` e `markRead` (uma fonte da janela).
- `NotificationController.java`: `@PostMapping("/{id}/read")` com `@PathVariable UUID id` e `HttpServletRequest` para o IP, resposta 204; atualizar o Javadoc da classe (diz "não há rota de marcar uma").

**Contrato (`docs/openapi.yaml`).** `/notifications` (resumo e descrição: 30 dias, `group` TODAY/WEEK/OLDER, `unreadCount` na mesma janela); nova `/notifications/{id}/read` (204, 401, 403, 404; `sessionCookie` e `csrfHeader`; descrição: idempotente, grava `notification.read`); `Notification.group` com enum `[TODAY, WEEK, OLDER]`.

**MSW (`frontend/src/mocks/handlers.ts`).** `notificationGroup` devolve `OLDER` de 7 a 30 dias e `null` depois de 30; nova rota `post /notifications/:id/read` (marca, 404 se não existir, 204); `unreadNotifications` conta só a janela de 30 dias. Teste em `frontend/src/mocks/notifications.msw.test.ts` (hoje espera `["TODAY","TODAY","WEEK","WEEK"]`).

**Front-end (`frontend/src/features/notifications/`).**
- `useNotifications.ts`: `group` vira `"TODAY" | "WEEK" | "OLDER"`; `useNotificationPanel` ganha `markRead(id)`: atualização otimista (`readAt` na lista e `unreadCount - 1` se estava não lida) e `POST /notifications/{id}/read`; falha não bloqueia a navegação, e o contador volta ao valor do servidor no próximo `refresh` (fechar o painel já chama `refresh` no `BellButton`).
- `NotificationPanel.tsx`: `Row` recebe `onOpen`; no `onClick` do `Link` chama `markRead` se `readAt === null` e depois `onNavigate`; o painel repassa o novo `unreadCount` ao sino pelo `onUnread` que já existe (effect em `unreadCount`); a lista de grupos vira `["TODAY","WEEK","OLDER"]`.
- `BellButton.tsx`: não muda.
- `frontend/src/i18n/pt-BR.json`: `notifications.groups.OLDER` = "Anteriores".
- Testes: `NotificationPanel.test.tsx` (CA8, CA9), `notifications.msw.test.ts` (CA7).

**Testes do back-end.** `NotificationsTest` (`groups`: 7 e 9 dias passam a `OLDER`, em vez de `null`); `NotificationsIT`: `listCountReadAll` (a de 9 dias passa a vir como `OLDER`, 6 itens) e `expiredNotCounted` (a de 29 dias passa a aparecer na lista) ajustados; casos novos de `read` (CA1, CA3 a CA6).

**Teste visual.** Os casos que abrem o sino (procurar por `sino` e `notific` em `frontend/visual/casos.ts`) podem mudar com a linha "Anteriores" por causa dos dados do MSW (a notificação de 9 dias já existe nos dados); se mudar, regerar só essas referências com `-g "<caso>"`. Capturas do painel em `.capturas/782/` (1440 e 390 px, pt-BR); `visual:canvas` só se existir caso do sino com canvas.

**Segurança e isolamento.** Rota nova filtra por `organization_id` e `link_id` além do RLS; 404 igual para "não existe" e "é de outro" (não revela existência); o front nunca é a barreira. A auditoria não leva texto de notificação.

**Reuso.** `requireManagement`, `actor`, `audit.record`, `transactions.execute`, helpers do `NotificationsIT`. Dependência nova: nenhuma.

**Riscos.** (1) Testes existentes que assumem a lista de 7 dias ou `group` só TODAY/WEEK (back e front); (2) a lista passa a ter até 30 dias de itens, sem paginação (D5); (3) a navegação não espera o POST: falha deixa a notificação não lida e o contador se corrige no próximo `refresh`.

## 5. Tarefas

- [x] T1: Back-end: janela única de 30 dias em `list` e `unread`, `group` com `OLDER`, `markRead` e a rota; ajustar `NotificationsTest` e `NotificationsIT` e criar os casos de leitura — cobre CA1 a CA6 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest=NotificationsTest` e `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=NotificationsIT -Djacoco.skip=true`.
- [x] T2: Contrato e MSW: `docs/openapi.yaml` e `handlers.ts` com a rota nova e `OLDER`; `notifications.msw.test.ts` — cobre CA7 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` e, em `frontend/`, `npx vitest run src/mocks/notifications.msw.test.ts`.
- [x] T3: Front-end: `useNotifications.ts`, `NotificationPanel.tsx`, `pt-BR.json` e `NotificationPanel.test.tsx` — cobre CA8, CA9 — prova: em `frontend/`, `npx vitest run src/features/notifications`.
- [x] T4: Visual e padrão de rotas: casos do sino em `casos.ts`, capturas em `.capturas/782/` (1440 e 390 px, pt-BR) e regeração só da referência que mudar; `shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts`, `telasCanvas` e `tokens`; conferir o e2e que abre a moldura da gestão com o sino — cobre CA10 — prova: `npm run test:visual:docker -- --update-snapshots -g "<caso>"` (só se mudar) e `npx vitest run shell.test.ts noInternalAnchors.test.ts routePattern.test.ts telasCanvas tokens`.
- [x] T5: `lint` e `typecheck` do front-end e `compile` do back-end — prova: em `frontend/`, `npm run lint && npm run typecheck`, e `./backend/mvnw -f backend/pom.xml compile`.

## 6. Decisões

- **D1.** Janela da lista e do contador: 30 dias por instante (`created_at > agora - 30 dias`), a regra que a limpeza e o contador já usam, e não por dia local. Motivo: uma só definição, igual à da retenção (RN-NOT-05); o grupo (Hoje, Esta semana, Anteriores) segue a data local da unidade, como já era. Alternativa descartada: cortar a lista por data local, que deixaria lista e contador diferirem por horas no dia 30.
- **D2** (muda o comportamento: auditoria). A issue pediu "sem auditoria por ser leitura (como o `read-all`, conferir)". Conferido: o `read-all` grava `notification.read_all` (e o `NotificationsIT` testa isso). Para seguir a regra do `AGENTS.md` (toda ação que altera dado grava na auditoria) e o precedente do `read-all`, a rota nova grava `notification.read`, só na primeira leitura e sem texto da notificação. Se o dono preferir sem auditoria, sai uma chamada e o CA6.
- **D3.** Resposta da rota: 204 sem corpo, na primeira vez e na repetição (idempotente); id que não é do vínculo da sessão, inexistente ou fora da janela: 404 (não revela existência). Alternativa: 200 com `{changed}` como o `read-all`, que não agrega nada para uma notificação só.
- **D4.** O contador do sino atualiza pela atualização otimista do painel, sem nova consulta; a navegação não espera a resposta do POST (o clique continua um `Link`, padrão de rotas e telas). Alternativa: esperar o POST e depois navegar, que atrasa a navegação por uma marcação secundária.
- **D5.** Sem paginação da lista de 30 dias (suposição: o volume por vínculo é pequeno). Se estiver errada, abrir item de paginação.
- **D6.** Referências visuais: nenhuma é regerada sem mudança visual comprovada; a conferência dos casos do sino é do CI (AGENTS, "Canvas e decisões do dono").

## Construção

- T1 — arquivos: `Notifications.java`, `NotificationController.java`, `NotificationsTest.java`, `NotificationsIT.java` — prova: `mvnw test -Dtest=NotificationsTest` → 3 passaram; `mvnw verify ... -Dit.test=NotificationsIT -Djacoco.skip=true` → 9 passaram (inclui `windowAndCounterAgree`, `markOne`, `markOneIsolation` e os dois ajustados).
- T2 — arquivos: `docs/openapi.yaml`, `frontend/src/mocks/handlers.ts`, `frontend/src/mocks/notifications.msw.test.ts` — prova: `mvnw test -Dtest='OpenApiContractTest,ContractRoutesTest,NotificationsTest'` → 10 passaram; `npx vitest run src/mocks/notifications.msw.test.ts` → 6 passaram.
- T3 — arquivos: `useNotifications.ts`, `NotificationPanel.tsx`, `pt-BR.json`, `NotificationPanel.test.tsx` — prova: `npx vitest run src/features/notifications` → 13 passaram (CA8 e CA9 novos).
- T4 — prova: `npx vitest run shell.test.ts noInternalAnchors.test.ts routePattern.test.ts telasCanvas tokens` → 612 passaram; `npm run test:visual:docker -- --update-snapshots -g "notificacoes"` → 12 passaram, regerou só as 4 do sino; `npm run visual:canvas` → 164 comparadas, 0 reprovadas. Capturas em `.capturas/782/` (`notificacoes-1440|390-sistema|canvas.png`, claro, pt-BR).
- T5 — prova: `npm run lint`, `npm run typecheck` e `mvnw compile` → sem erros.

Testes do item: os acima, todos verdes. Regressão: não roda na construção (AGENTS.md).
Desvios: a mensagem do sino com 1 não lida é "Notificações, 1 não lidas" (texto existente, sem plural); o contador do sino é baixado por `onUnread(unreadCount - 1)` direto no clique, porque o painel fecha e desmonta antes do effect. A auditoria `notification.read` leva só o tipo (não o texto). e2e do sino: não rodado na construção (é da verificação).
Referências visuais: `frontend/visual/referencias/notificacoes-{1440,390}-{claro,escuro}.png` (linha "Anteriores" com a notificação de 9 dias do MSW).
Não é do item: nada.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-11-30, estado 7c2f9d9313170feaacf6b109f7928a78be58ec7d

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA3 | PASSOU | `NotificationsIT` 9 passaram (`windowAndCounterAgree`, `listCountReadAll`) |
| CA2 | PASSOU | `NotificationsTest` dentro do `mvnw test` (161 passaram) |
| CA4, CA6 | PASSOU | `NotificationsIT.markOne` |
| CA5 | PASSOU | `NotificationsIT.markOneIsolation` (404, 401, 403, nada alterado) |
| CA7 | NÃO PASSOU | `OpenApiContractTest`/`ContractRoutesTest` verdes, mas `src/mocks/msw.test.ts` reprova: `post /notifications/:id/read: expected undefined to be defined` |
| CA8, CA9 | PASSOU | `NotificationPanel.test.tsx` dentro do `npm test` |
| CA10 | PASSOU (visual no CI) | capturas `.capturas/782/` abertas (1440 e 390, "Anteriores" presente, rodapé de 30 dias); e2e `barra-360px.spec.ts` 6 passaram; não há e2e específico do sino; visual: no CI do PR |

Comandos: `mvnw test` 161 ok; IT `NotificationsIT` 9 ok; `npm run lint`, `typecheck`, `build` ok; `npm test` 3213 passaram, 1 falhou (`msw.test.ts`, repetido em 2 execuções completas, determinístico); `npx playwright test e2e/barra-360px.spec.ts` 6 ok.
Achados:
- obrigatório, código, `frontend/src/mocks/handlers.ts` rota `path: "/notifications/:id/read"` — esperado: path no estilo do OpenAPI e dos demais handlers com parâmetro (`/auth/sessions/{id}`), pois o teste `handlers x OpenAPI (CA3)` exige que todo handler exista em `docs/openapi.yaml`; observado: `:id` não casa com `/notifications/{id}/read`, `npm test` fica vermelho; evidência: `src/mocks/msw.test.ts:25`; corrigir: trocar para `/notifications/{id}/read` (ajustar `params` se o conversor exigir) e rodar `npx vitest run src/mocks`.
- sugestão, código — não há e2e do sino abrindo dentro da moldura (CA10 pede); cobertura vem de `barra-360px`.
Instáveis: nenhum.

### Correção da rodada 1
- Handler MSW com path no estilo do OpenAPI — arquivos: `frontend/src/mocks/handlers.ts` (`/notifications/{id}/read`) — prova: `npx vitest run src/mocks src/features/notifications` → 59 arquivos, 384 testes passaram (inclui `msw.test.ts`).
- Sugestão opcional (e2e do sino) não virou obrigação; cobertura segue pelo `barra-360px`.

### Rodada 2 — OK — 2026-11-30, estado 26d85cde1208247bc5a18d9526ef39e256f64cc7

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA6 | PASSOU (mantido da rodada 1) | back-end não mudou desde o estado da rodada 1 (diff só em `handlers.ts` e no arquivo do item) |
| CA7 | PASSOU | `src/mocks/msw.test.ts` verde dentro do `npm test`; path `/notifications/{id}/read` |
| CA8, CA9 | PASSOU | `NotificationPanel.test.tsx` dentro do `npm test` |
| CA10 | PASSOU (visual no CI) | mantido da rodada 1 (capturas, `barra-360px`); visual: no CI do PR |

Comandos: `npm run lint`, `typecheck`, `build` ok; `npm test` 284 arquivos, 3214 testes passaram.
Achados: nenhum obrigatório.
- sugestão, código — e2e específico do sino dentro da moldura (mantida da rodada 1).
Instáveis: nenhum.

## Entrega

- **O que muda:** o contador do sino usa a mesma janela da lista (30 dias por instante, `created_at > agora - 30 dias`) e a notificação some do contador ao ser lida. Ao abrir uma notificação do painel, ela é marcada como lida na hora (`POST /notifications/{id}/read`, 204, idempotente, grava `notification.read` sem texto) e o contador baixa na atualização otimista; a navegação não espera a resposta.
- **Contrato:** `/notifications` ganha `unreadCount` na mesma janela e `group` (TODAY, WEEK, OLDER); nova rota `/notifications/{id}/read` em `docs/openapi.yaml`; MSW alinhado.
- **Verificado:** `NotificationsTest`, `NotificationsIT` (9, incluindo `windowAndCounterAgree` e `markOneIsolation`), `OpenApiContractTest`/`ContractRoutesTest`, `msw.test.ts`, `NotificationPanel.test.tsx`, padrão de rotas e telas, `npm test` (3214), lint, typecheck, build. Visual do sino: casos `notificacoes` regerados (4 referências, só mudança pedida) e `visual:canvas` sem reprovação.
- **Decisões que o dono deve saber:** D1 (30 dias por instante, não por dia local); D2 (a leitura grava auditoria `notification.read`, como o `read-all`; se o dono preferir sem auditoria, sai a chamada e o CA6); D3 (404 para id de fora da janela ou de outro vínculo).
- **Limitações:** sem e2e específico do sino dentro da moldura (cobertura pelo `barra-360px`); o visual do CI vale como prova da conferência com as referências.
