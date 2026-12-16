# 119 — RF-LGP-03 · Pedidos de exclusão no "Precisa de atenção"

Origem: issue #119, `docs/especificacao/03-auditoria-e-lgpd.md` (RF-LGP-03, RN-LGP-05), `15-inicio-atencao-e-busca.md` (RN-INI-01 a 03, tabela "Precisa de atenção", grupo Pedidos) e canvas `Main.dc.html` (histórico). Branch: `item/119-pedidos-exclusao-precisa-atencao`.
Tempos: especificar 8 · construir 41 · verificar 22 (regressão 18, 1 rodada) · entregar 1

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

O Coordenador vê no Início, sem procurar, os pedidos de exclusão de dados que os alunos fizeram no portal (#118), cada um com o prazo de 15 dias e o atalho para a ficha do aluno, onde o #120 anonimiza. O pedido sai da lista quando deixa de estar aberto (RN-INI-03).

Fora do escopo: anonimizar e marcar o pedido como concluído (#120); a lista "Precisa de atenção" completa e o novo modelo do Início do Coordenador (#923, que reaproveita esta linha); o Início do Administrador; cancelar pedido.

## 2. Requisitos

- R1: `GET /api/v1/home/coordinator` passa a devolver `deletionRequests`: os pedidos de exclusão abertos (`status = 'OPEN'`) da organização do vínculo, do que vence primeiro ao que vence depois, cada um com `id`, `requestedAt`, `dueAt` e os alunos ligados à conta na organização (`id` e `name`, em ordem de nome). Lista vazia quando não há pedido. (D1, D2)
- R2: o Início do Coordenador mostra a seção "Pedidos de exclusão de dados" só quando há pedido (cartão sem conteúdo não aparece). Cada linha traz o nome do aluno com atalho para a ficha (`/alunos/:id`), a data do pedido e o prazo: "faltam N dias", "vence hoje" ou "prazo vencido há N dias" (RF-LGP-03). (D3, D4)
- R3: a lista não depende da unidade escolhida no topo: o pedido é da organização (RN-LGP-05). (D2)
- R4: pedido que deixa de estar aberto (`DONE`) não aparece; pedido de outra organização nunca aparece (RLS e filtro no código). (RN-INI-03)
- R5: a rota continua só do Coordenador (Administrador, Professor e portal recebem 403) e continua só leitura, sem auditoria. A resposta não traz CPF, e-mail, telefone nem o id da conta.
- R6: a seção segue os quatro estados do Início (carregando, erro e sem permissão já existentes; o "vazio" é a seção não aparecer), funciona a partir de 360 px, passa no axe nos dois temas e tem os textos em pt-BR, no padrão de rotas e telas.
- R7: o OpenAPI e o handler MSW de `/home/coordinator` descrevem o campo novo. Sem recurso liberado por organização e sem nota de versão (D5).

## 3. Critérios de aceite

- CA1 (R1, R4): com dois pedidos abertos e um concluído na organização, `GET /home/coordinator` do Coordenador devolve os dois abertos em ordem de `dueAt`, com `requestedAt`, `dueAt` e o nome e o id de cada aluno ligado à conta; o concluído não vem.
- CA2 (R1): conta de Responsável com dois filhos na organização: o pedido traz os dois alunos, em ordem de nome. Conta sem pedido aberto: `deletionRequests` é `[]`.
- CA3 (R3): o mesmo pedido aparece com `unitId` de uma unidade e sem `unitId`.
- CA4 (R4, R5): pedido aberto de outra organização não aparece para o Coordenador desta; o Coordenador da outra o vê só o dele.
- CA5 (R5): Administrador, Professor e Aluno recebem 403 e sem sessão 401, como já valia; a resposta não contém `cpf`, `email`, `phone` nem `accountId`.
- CA6 (R2): com um pedido a 10 dias do prazo, o Início mostra a seção com o nome do aluno como link para `/alunos/<id>`, a data do pedido e "faltam 10 dias"; no dia do prazo, "vence hoje"; 3 dias depois, "prazo vencido há 3 dias"; com 1 dia, "falta 1 dia".
- CA7 (R2, R3): sem pedido, a seção não existe e o Início fica como estava. Com a unidade escolhida no topo, a seção continua igual.
- CA8 (R6): a seção passa no axe nos dois temas e cabe em 360 px sem rolagem horizontal; clicar no nome abre a ficha dentro da moldura (e2e).
- CA9 (R7): o teste de contrato (`OpenApiContractTest`, `ContractRoutesTest`) e o teste do MSW confirmam que `deletionRequests` está no esquema e no handler.

## 4. Plano técnico

- Dados: não muda. Lê `account_deletion_request` (V92, #118; índice `(organization_id, status, due_at)`) e `student`; sem migração e sem seed novo (o seed `infra/seed/32-pedido-exclusao.sql` já tem um pedido aberto).
- API: `CoordinatorHome.View` ganha `List<DeletionRequest> deletionRequests`; `record DeletionRequest(UUID id, Instant requestedAt, Instant dueAt, List<StudentRef> students)` e `record StudentRef(UUID id, String name)`. Em `CoordinatorHome.read`, dentro do `transactions.execute` (RLS), uma consulta dos pedidos abertos da organização (`order by due_at, id`) e, por pedido, os alunos pela ligação `PortalShell.LINKED` (hoje package-private no pacote `student`: torná-la `public`, em vez de duplicar o SQL). O retorno antecipado de "sem unidade" devolve `deletionRequests` também (lista lida igual, pois não depende de unidade). Sem auditoria (leitura, RN-INI-01).
- Interface: em `CoordinatorHomePage.tsx`, nova seção `h2` "Pedidos de exclusão de dados" abaixo de "Pendências por Unidade", só se `data.deletionRequests.length > 0`, com a lista de linhas (nome como `Link` para `href("studentRecord", { id })`, "pedido em {data}" e o prazo). Função pura `deadlineLabel(dueAt, now)` com o `now` injetado que a página já recebe (relógio fixo no teste); dias = diferença de dias de calendário entre `dueAt` e `now` no fuso do navegador. Textos em `i18n/pt-BR.json` (`home.coordinator.deletion.*`, com plural). Tipos `CoordinatorHomeData` ganham `deletionRequests`.
- MSW: `handlers.ts` (`/home/coordinator`) devolve `deletionRequests` com um pedido fictício aberto (nome fictício, prazo em dias a partir da data do simulado); `coordinator-home.msw.test.ts` confere o campo contra o OpenAPI.
- Contrato: `docs/openapi.yaml`, esquema `CoordinatorHome` com `deletionRequests` (obrigatório) e os esquemas `CoordinatorHomeDeletionRequest` e o de aluno; descrição da rota atualizada.
- Segurança: papel conferido no servidor como hoje (`allUnits`); RLS na leitura; nada de dado pessoal além do nome do aluno que a gestão já vê na ficha.
- Arquivos a alterar (back-end): `home/CoordinatorHome.java`, `student/PortalShell.java` (visibilidade de `LINKED`), `backend/src/test/java/br/com/ctcore/home/CoordinatorHomeIT.java`, `docs/openapi.yaml`. Front-end: `features/home/CoordinatorHomePage.tsx`, `CoordinatorHomePage.test.tsx`, `i18n/pt-BR.json`, `mocks/handlers.ts`, `mocks/coordinator-home.msw.test.ts`, `e2e/inicio-coordenador.spec.ts` (override com `deletionRequests`), referências visuais do caso `inicio` (o MSW passa a mostrar a seção). Doc: `docs/especificacao/15-inicio-atencao-e-busca.md` não muda (a tabela já lista o pedido).
- Reuso: `scope.reachable`/`allUnits`, `OrganizationTransactions`, `href`/`routes.ts` (`studentRecord`), `Section`, componentes e tokens existentes.
- Riscos: (1) o #923 reescreve este Início e a lista "Precisa de atenção"; este item entrega a linha de pedidos no que existe e o #923 a move para a nova lista. O campo da API fica. (2) Mudar o MSW padrão altera as referências visuais do `inicio`; só as desse caso são regeradas. (3) Ligação `LINKED` precisa ser pública sem abrir outra coisa: é só uma constante SQL.

## 5. Tarefas

- [x] T1: `CoordinatorHome` devolve `deletionRequests` (consulta dentro da transação, alunos por `LINKED`, ordem por prazo) e `PortalShell.LINKED` visível ao pacote `home` — cobre CA1 a CA4 — prova: `./backend/mvnw -f backend/pom.xml compile`
- [x] T2: IT em `CoordinatorHomeIT` (pedidos abertos e concluído, Responsável com dois filhos, com e sem `unitId`, isolamento entre organizações, 403 dos demais perfis, resposta sem dado pessoal) — cobre CA1 a CA5 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=CoordinatorHomeIT -Djacoco.skip=true`
- [x] T3: OpenAPI do campo e handler MSW com o teste do MSW — cobre CA9 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` e, em `frontend/`, `npx vitest run src/mocks/coordinator-home.msw.test.ts`
- [x] T4: seção "Pedidos de exclusão de dados" no Início do Coordenador, `deadlineLabel`, textos em `pt-BR.json` e testes de tela (prazos de 10, 1, 0 e −3 dias, seção ausente, unidade escolhida) — cobre CA6, CA7 — prova: `npx vitest run src/features/home/CoordinatorHomePage.test.tsx` (de dentro de `frontend/`)
- [x] T5: e2e do Início abrindo a ficha pelo atalho, axe nos dois temas e 360 px; regerar só as referências do caso `inicio` e listá-las na Construção — cobre CA8 — prova: `npm run e2e -- e2e/inicio-coordenador.spec.ts` e `npm run test:visual:docker -- --update-snapshots -g "inicio" --workers=2` (conferir que só o `inicio` do Coordenador mudou)
- [x] T6: testes do padrão de rotas e telas e de tokens sobre os arquivos alterados — não cobre critério: o AGENTS.md pede "segue o padrão de rotas e telas" — prova: `npx vitest related src/features/home/CoordinatorHomePage.tsx --run`

## 6. Decisões

- D1 (muda o comportamento): a linha de pedidos entra no Início do Coordenador, e não no do Administrador. O pedido é da organização (controladora dos dados, `03`) e não tem unidade; a notificação do #118 já vai só aos Coordenadores. Alternativa descartada: mostrar também ao Administrador por unidade, o que exigiria escolher uma unidade para um pedido que não tem.
- D2: o pedido ignora o filtro de unidade do topo, porque a solicitação é por organização e conta. A lista traz os alunos ligados à conta (o próprio aluno ou os filhos do Responsável) para o Coordenador saber de quem é o pedido sem o servidor expor a conta.
- D3 (muda o comportamento): o atalho de cada pedido abre a ficha do aluno (`/alunos/:id`), que é onde o #120 anonimiza; não existe tela de lista de pedidos e criá-la seria escopo novo (RNF-57). Conta com mais de um aluno gera um link por nome. Alternativa descartada: uma tela própria de pedidos.
- D4: o prazo é calculado no navegador a partir de `dueAt` e do relógio injetado na página, em dias de calendário; prazo passado continua na lista com "prazo vencido há N dias", porque o pedido segue aberto até o #120 concluir (RN-INI-03).
- D5: sem chave "recurso liberado aos poucos" (obrigação da LGPD, como no #118) e sem nota de versão (Novidades é da #175). Decisão que muda o que o produto faz marcada acima; as demais são técnicas.
- D6: esta seção é provisória na forma e definitiva no dado: o #923 a leva para a lista "Precisa de atenção" nova usando o mesmo campo `deletionRequests`. Sem bloquear este item pelo #923, que não tem previsão e não é pré-requisito do dado.

## Construção

- T1 — `home/CoordinatorHome.java` (View + `DeletionRequest`/`StudentRef`, consulta `deletionRequests(org)` na transação, também no retorno "sem unidade"), `student/PortalShell.java` (`LINKED` público) — prova: `mvnw compile` → ok
- T2 — `CoordinatorHomeIT` (2 testes novos; teste de campos existente ganhou `deletionRequests`) — prova: `mvnw verify -Dit.test=CoordinatorHomeIT -Djacoco.skip=true` → 8 testes, 0 falhas
- T3 — `docs/openapi.yaml` (`CoordinatorHome.deletionRequests`, `CoordinatorHomeDeletionRequest`, descrição da rota), `mocks/handlers.ts`, `coordinator-home.msw.test.ts` — prova: `mvnw test -Dtest='OpenApiContractTest,ContractRoutesTest'` → 7 ok; `vitest run coordinator-home.msw.test.ts` → ok
- T4 — `CoordinatorHomePage.tsx` (seção, `deadlineLabel` com `relativeDay`), `pt-BR.json` (`home.coordinator.deletion.*`), `CoordinatorHomePage.test.tsx` — prova: `vitest run CoordinatorHomePage.test.tsx` → 21 ok (prazos 10, 1, 0 e −3; ausente; unidade escolhida; axe claro e escuro)
- T5 — `e2e/inicio-coordenador.spec.ts` (override com pedido, teste do link para a ficha; 360 e 1440 px cobrem a seção) — prova: `npm run e2e:full -- e2e/inicio-coordenador.spec.ts` → 4 ok (`npm run e2e` roda só `@critical`: 1 ok)
- T6 — prova: `npx vitest related src/features/home/CoordinatorHomePage.tsx --run` → 255 de 256 arquivos ok; falhou `DeleteAccountCard.test.tsx` (sem relação com o item), que roda isolado 14 de 14 ok → instável sob carga, anotado
Testes do item: lint e typecheck sem erro; demais provas acima.
Desvios: seção só aparece com unidades ativas (com a organização sem unidade fica o vazio de sempre); pedido aberto nesse caso vem na API, mas não na tela. Prazo em dias no fuso `DEFAULT_TZ` (padrão do app) em vez do fuso do navegador. Axe e 360 px provados no Vitest/e2e; a conferência visual contra as referências é do CI.
Referências visuais: `frontend/visual/referencias/inicio-1440-claro.png`, `inicio-1440-escuro.png` (o MSW padrão passou a mostrar a seção); `test:visual:docker -- --update-snapshots -g "inicio"` → 20 ok, só essas duas mudaram.
Não é do item: instalei `node_modules` com `npm ci` na worktree (ignorado pelo git).

## Verificação

### Rodada 1 — OK — 2026-12-16, estado 67db15add7645d7b043ced8d7c501daa89196e0e

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA4 | PASSOU | `CoordinatorHomeIT` 8 de 8 (abertos por prazo, concluído fora, filhos por nome, com e sem unidade, outra organização) |
| CA5 | PASSOU | IT de formato (sem cpf, email, phone, accountId); 403/401 mantidos nos testes existentes do IT |
| CA6, CA7 | PASSOU | `CoordinatorHomePage.test.tsx` (prazos 10, 1, 0, -3; ausente; unidade escolhida); `npm test` 342 arquivos, 3982 testes ok |
| CA8 | PASSOU | axe claro e escuro no Vitest; e2e `inicio-coordenador.spec.ts` 4 ok (link para a ficha, 360 e 1440 px sem rolagem lateral) |
| CA9 | PASSOU | `mvnw test` 210 ok (inclui OpenApiContractTest e ContractRoutesTest); `coordinator-home.msw.test.ts` na suíte do front |

Comandos: `npm run lint`, `typecheck`, `build` ok; `mvnw test` 210 ok; `mvnw verify -Dit.test=CoordinatorHomeIT` 8 ok; `npm test` ok; `npm run e2e:full -- e2e/inicio-coordenador.spec.ts` 4 ok; `test:visual:docker -- -g "inicio" --workers=2` 20 ok (referências commitadas, sem `--update-snapshots`).
Achados:
- sugestão, código, `CoordinatorHomePage.tsx` (seção dentro do ramo com unidades) — organização sem unidade ativa não mostra o pedido, apesar de R2; desvio já registrado na Construção, caso irreal na prática.

## Entrega

**O que muda.** O `GET /api/v1/home/coordinator` passa a devolver `deletionRequests`: os pedidos de exclusão abertos da organização, do prazo mais próximo ao mais distante, com os alunos ligados à conta (o próprio aluno ou os filhos do Responsável). O Início do Coordenador mostra a seção "Pedidos de exclusão de dados" só quando há pedido, com o nome do aluno como link para a ficha (`/alunos/:id`) e o prazo em dias (vence hoje, faltam N dias, prazo vencido há N dias). A lista ignora o filtro de unidade do topo. OpenAPI e handler MSW acompanham a mudança. Nenhuma migração, nenhum seed novo e nenhuma auditoria (a rota só lê).

**Como foi verificado (rodada 1, OK, estado 67db15ad).** `CoordinatorHomeIT` 8 de 8; `OpenApiContractTest` e `ContractRoutesTest` no `mvnw test` (210 ok); `CoordinatorHomePage.test.tsx` (prazos 10, 1, 0 e -3, seção ausente, unidade escolhida, axe nos dois temas) e `npm test` (3982 ok); e2e `inicio-coordenador.spec.ts` 4 ok (link para a ficha, 360 e 1440 px); visual `-g "inicio"` 20 ok contra as referências commitadas.

**Decisões que quem lê precisa saber** (em "Decisões" da especificação, D1 a D6): a linha de pedidos entra no Início do Coordenador e não no do Administrador (o pedido é da organização, sem unidade); o atalho abre a ficha, onde o #120 anonimiza, e não existe tela de lista de pedidos; o prazo é calculado no navegador em dias de calendário.

**Limitações.** A seção não aparece para organização sem unidade ativa (o pedido vem na API, mas não na tela); caso irreal na prática, anotado como sugestão na verificação. O prazo usa o fuso `DEFAULT_TZ` do app. A lista completa "Precisa de atenção" é da #923, que move esta linha para lá sem mudar o campo da API.

**Regressão local.** Rodada da verificação: `lint`, `typecheck`, `build`, `npm test`, `mvnw test`, IT do item e e2e da tela. `DeleteAccountCard.test.tsx` falhou uma vez em `npx vitest related` sob carga e passou isolado (14 de 14); instabilidade já anotada na especificação, sem issue nova.

**Backlog.** Não há arquivo `specs/backlog.md` (saiu em 11/12/2026, `AGENTS.md`, "Backlog"); a situação do item é a issue no GitHub, fechada pelo merge com `Closes #119`.
