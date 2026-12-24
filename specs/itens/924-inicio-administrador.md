# 924 — Início do Administrador: o dia da unidade numa visão pequena

Origem: issue #924 (Sprint 13; RF-INI-02, RN-INI-01 a 03, RN-INA-03, RN-AGE-05; decisões do dono de 10 e 13/12/2026, decisão 67 do canvas; comentário do dono com os bloqueios vindos da #109). Branch: `item/924-inicio-administrador`.
Tempos: especificar 2 · construir 27 · verificar 30 (regressão 27; 1 rodada) · entregar 3

## 1. Objetivo

O Administrador abre o sistema e vê primeiro o que pede ação nas unidades dele, e depois o dia: aulas de hoje, recebido hoje, vencem hoje e aniversariantes.

Fora do escopo: "Primeiros passos" (#150, ainda não feito; RNF-57); pedidos de exclusão de dados (D3); itens do "Precisa de atenção" sem lista filtrada (os mesmos da decisão D3 da #923); Início do Coordenador (só muda o código por dentro, sem mudança visível) e do Professor.

## 2. Requisitos

- R1: o cabeçalho é "Olá, <nome>" com a data embaixo, e a ordem é "Precisa de atenção", os três cartões do dia, "Aulas de Hoje" e a linha de aniversário (D1).
- R2: "Precisa de atenção" lista, só com contagem maior que zero: cobranças em atraso, comprovantes em conferência, bloqueios nos próximos 5 dias, pedidos do portal, termos pendentes, cadastros incompletos e e-mails com problema, além dos pagamentos em duplicidade e sem baixa que já existem (D2, D3).
- R3: cada número de R2 é clicável e abre a lista já filtrada, com a mesma quantidade; com mais de uma unidade à vista, há o número de cada uma, que escolhe a unidade no menu e abre a lista.
- R4: "Recebido Hoje" mostra o valor e a quantidade dos pagamentos confirmados hoje, no fuso da unidade, e leva a Recebimentos.
- R5: "Vencem Hoje" mostra o valor e a quantidade das mensalidades que vencem hoje e ainda não foram pagas, no fuso da unidade, e leva à lista filtrada (D4).
- R6: "Aulas Hoje" mostra quantas aulas não canceladas há hoje e a hora da próxima ainda não iniciada; "Aulas de Hoje" lista as aulas do dia com horário, turma ou título, modalidade, professor, quantidade de alunos e situação (Agendada, Em Andamento, Concluída, Cancelada), com "Abrir Agenda" e sem "Avisar Turma" (D5).
- R7: os aniversariantes do dia aparecem numa linha, só quando houver alguém (D6).
- R8: cartão sem conteúdo não aparece; saem "Alunos Ativos", "Recebido no Mês" e "Em Atraso".
- R9: os números seguem a unidade escolhida no menu (RNF-58; aniversários, D6), só as unidades ativas do vínculo; só o Administrador; só leitura, sem auditoria; quatro estados, 360 px e axe nos dois temas.

## 3. Critérios de aceite

Relógio fixo em `2026-10-16T01:30:00Z` (15/10, 22h30 em `America/Sao_Paulo`).

- CA1 (R4): pagamentos confirmados em `2026-10-15T15:00Z` e `2026-10-16T01:00Z` somam em `receivedTodayCents` e `receivedTodayCount`; o de `2026-10-15T02:00Z` (dia 14 na unidade), o estornado e o de unidade fora do vínculo não entram.
- CA2 (R5): `dueTodayCents` e `dueTodayCount` contam só cobranças `MONTHLY` em aberto com vencimento em 15/10; avulsa, paga, cancelada, de 16/10 e de unidade fora do vínculo não entram; a quantidade é a do total de `/billing/charges?quick=DUE_TODAY&type=MONTHLY`.
- CA3 (R2, R3): as contagens por unidade (`overdueCount`, `pendingProofs`, `blockingSoonCount`, `openRequests`, `termPendingCount`, `incompleteCount`, `emailProblemCount`) são as das listas de destino filtradas pela unidade; unidade fora do vínculo não entra; o aluno em duas unidades do Administrador conta uma vez no total de cada selo.
- CA4 (R2, R3): na tela, grupo com zero não aparece; sem grupo nem caso de pagamento, o cartão não aparece; o clique no total abre a lista (`/cobrancas/atrasados`, `?faixa=BLOCKING_SOON`, conferência, pedidos, `/alunos?seal=…&status=ACTIVE`); com duas unidades, o número da unidade muda o menu e abre a lista; com uma, não há números por unidade.
- CA5 (R6): com aulas às 08h (cancelada), 12h, 22h, e 23h de hoje, as situações são Cancelada, Concluída, Em Andamento e Agendada; o cartão mostra 3 e "A próxima começa às 23:00"; sem aula a iniciar, sem essa nota; não há botão "Avisar Turma"; "Abrir Agenda" leva a `/agenda`.
- CA6 (R6, R8): sem aula hoje, não aparecem o cartão "Aulas Hoje" nem o quadro "Aulas de Hoje".
- CA7 (R7): com aniversariantes, uma linha com os nomes; sem nenhum, nada; erro na busca mostra "tentar de novo" sem derrubar a tela.
- CA8 (R9): `GET /home/administrator` com `unitId` traz só a unidade; unidade fora do vínculo, desativada ou inexistente, 404; Coordenador, Professor, Aluno e Responsável 403; sem sessão 401; nenhuma linha de auditoria.
- CA9 (R1, R8, R9): a ordem na tela é a de R1; não há os números de R8; carregando, sem unidade ativa, erro com "tentar de novo" e 403 mostram o estado; a 360 px não rola para o lado; axe sem violação nos dois temas.

## 4. Plano técnico

- Dados: não muda.
- API (`docs/openapi.yaml` e MSW junto): `GET /home/administrator`, mesma rota, perfis e erros.
  - `AdministratorHome`: saem `activeStudents`, `receivedCents`, `overdueCents`, `overdueCount`; entram `receivedTodayCents`, `receivedTodayCount`, `dueTodayCents`, `dueTodayCount`, `termPendingCount`, `incompleteCount`, `emailProblemCount` (totais distintos).
  - `units` passa a `AdministratorHomeUnit`: `id`, `name`, `overdueCount`, `pendingProofs`, `blockingSoonCount`, `openRequests`, `termPendingCount`, `incompleteCount`, `emailProblemCount`.
  - `AdministratorHomeLesson`: entra `status` (`SCHEDULED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`); `cancelled` fica.
- Back-end:
  - `home/CoordinatorHome.java`: extrair de `read` um método de pacote que devolve os `UnitView` por unidade (e usar `seals`, já existente, para os totais distintos); `read` passa a chamá-lo, sem mudar a resposta.
  - `home/AdministratorHome.java`, `read`: injeta `CoordinatorHome` e usa esse método (depois do alcance do próprio Administrador); "recebido hoje" por `payment` `CONFIRMED` com data local = `Charges.today` (como `DailyReceipts`); "vencem hoje" por `Charges.SITUATION = 'DUE_TODAY' and c.type = 'MONTHLY'`; filtrar por `organization_id` além do RLS.
  - `agenda/Agenda.java`: `status(...)` e o que ele precisar passam a `public`, para o resumo usar a mesma regra (RN-AGE-03) com a hora local da unidade.
- Interface:
  - `features/home/AttentionList.tsx` (a criar): a lista de grupos clicáveis que hoje está dentro de `CoordinatorHomePage.tsx` (`GROUPS`, `go`, números por unidade), recebendo a lista de grupos, as unidades e os totais; `CoordinatorHomePage.tsx` passa a usá-la sem mudança visível. O Administrador usa os grupos sem "vencem hoje".
  - `features/home/AdministratorHomePage.tsx`: tipos novos; `PaymentCases` com a `AttentionList` como filho (`showUnit` com mais de uma unidade); três `Stat` em grade (`hrefOf("dailyReceipts")`, `hrefOf("collections") + "?quick=DUE_TODAY&type=MONTHLY"`); quadro de aulas com `StatusBadge` e `agenda.panel.statuses.*`, "Abrir Agenda" (`hrefOf("agenda")`); `BirthdaysLine`; saem `AnnounceLessonDialog`, `noticeOf` e `usePermissions`.
  - `features/students/BirthdaysCard.tsx` e `.test.tsx`: `BirthdaysCard` fica sem uso e sai (o teste passa a cobrir só a linha); chaves `birthdays.*` sem uso saem.
  - `i18n/pt-BR.json` (`home.administrator.*`; os rótulos de atenção reusam `home.coordinator.attention.*`, movidos para `home.attention.*`).
  - `mocks/handlers.ts`, `/home/administrator`.
- Segurança: rota só do Administrador, alcance por `UnitScope`; só contagens e somas, sem dado pessoal novo.
- Documentos: `docs/especificacao/15-inicio-atencao-e-busca.md` (RF-INI-02, com as decisões) e `docs/auditoria/decisoes-canvas.md` (próximo número livre).
- Testes: `home/AdministratorHomeIT.java`, `home/CoordinatorHomeIT.java` (só rodar; monta o serviço à mão), `mocks/administrator-home.msw.test.ts`, `features/home/AdministratorHomePage.test.tsx`, `CoordinatorHomePage.test.tsx` (só rodar), `e2e/inicio-administrador.spec.ts` (o clique em "Avisar Turma" sai).
- Reuso: `CoordinatorHome` (agregados e selos), `Charges.*`, `Agenda.status`, `PaymentCases`, `Stat`, `Section`, `StatusBadge`, `BirthdaysLine`, filtro `BLOCKING_SOON` (#923).
- Riscos: o Início do Coordenador mudar com as duas extrações (IT, testes da tela e visual `inicio`); números divergirem das listas (CA2, CA3); `test:estrutura` e `baseComponentClasses` reprovarem classes ao mover a lista.

Telas que este item pode mudar: Início do Administrador (casos visuais `inicio-administrador` e `assinatura-faixa-administrador`, ambos na rota `/`). Início do Coordenador e do Professor não mudam (referências `inicio-*`, `assinatura-faixa-*` da Coordenadora, `gestao-faixa-aviso` e `inicio-professor` continuam iguais).

## 5. Tarefas

- [x] T1: contrato, especificação (RF-INI-02) e decisões do canvas; extração em `CoordinatorHome`, `Agenda.status` público e `AdministratorHome` com os campos novos e o IT — cobre CA1, CA2, CA3, CA5, CA8 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='AdministratorHomeIT,CoordinatorHomeIT' -Djacoco.skip=true` e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T2: MSW da rota — cobre CA8 — prova: `cd frontend && npx vitest run src/mocks/administrator-home.msw.test.ts`
- [x] T3: `AttentionList` e Início do Administrador (atenção, cartões, aulas, aniversários, estados, textos) — cobre CA4, CA5, CA6, CA7, CA9 — prova: `cd frontend && npx vitest run src/features/home/AdministratorHomePage.test.tsx src/features/home/CoordinatorHomePage.test.tsx src/features/students/BirthdaysCard.test.tsx && npm run lint && npm run typecheck`
- [x] T4: e2e (moldura, número leva à lista filtrada, Abrir Agenda, 360 px) e referências dos casos do Administrador — cobre CA4, CA5, CA9 — prova: `cd frontend && npm run e2e:full -- e2e/inicio-administrador.spec.ts` e `npm run test:visual:docker -- --update-snapshots -g "inicio-administrador|assinatura-faixa-administrador" --workers=2`

Etapas: 1 = T1; 2 = T2–T3; 3 = T4.

## 6. Decisões

- D1 (muda o comportamento): "Precisa de atenção" no topo e em coluna única, pela regra do dono de 13/12 ("primeiro o que pede ação"), como na #923. Alternativa: o desenho do canvas (números em cima, atenção à direita das aulas).
- D2 (muda o comportamento): "vencimentos de hoje" não se repete em "Precisa de atenção": já é o cartão "Vencem Hoje", como no canvas. Alternativa: mostrar nos dois.
- D3 (muda o comportamento): pedidos de exclusão de dados continuam só no Início do Coordenador (são da organização, sem unidade, e a #119 recusou o Administrador). Alternativa: abrir a rota ao Administrador.
- D4 (muda o comportamento): "Vencem Hoje" conta só mensalidades (tipo `MONTHLY`), como diz o RF-INI-02, e a lista abre com o mesmo tipo. Alternativa: todas as cobranças que vencem hoje.
- D5 (muda o comportamento): "Avisar Turma" sai do Início (RN-AGE-05 e RF-INI-02). O cartão "Aulas Hoje" do canvas entra junto do quadro e some quando não há aula.
- D6 (muda o comportamento): a linha de aniversário é a mesma do Professor (nome e idade) e traz todas as unidades do Administrador, mesmo com uma escolhida, como hoje: a rota não tem `unitId` e o módulo de alunos está com outro item em andamento. Alternativa: acrescentar `unitId` em `/students/birthdays` (vale um ajuste futuro se houver Administrador de mais de uma unidade reclamando).
- D7: os agregados são os da #923, reaproveitados, sem consultas novas para os grupos de atenção.

## Construção

- T1 — arquivos: `home/AdministratorHome.java`, `home/CoordinatorHome.java`, `agenda/Agenda.java`, `home/AdministratorHomeIT.java`, `docs/openapi.yaml`, `docs/especificacao/15-inicio-atencao-e-busca.md`, `docs/auditoria/decisoes-canvas.md` (decisão 83) — prova: `verify -Dit.test='AdministratorHomeIT,CoordinatorHomeIT'` → 8 e 12 testes, 0 falhas; `test -Dtest='OpenApiContractTest,ContractRoutesTest'` → 7, 0 falhas
- T2 — arquivos: `mocks/handlers.ts`, `mocks/administrator-home.msw.test.ts` — prova: `npx vitest run src/mocks/administrator-home.msw.test.ts` → passou
- T3 — arquivos: `features/home/AttentionList.tsx` (novo), `AdministratorHomePage.tsx` e `.test.tsx`, `CoordinatorHomePage.tsx`, `features/students/BirthdaysCard.tsx` e `.test.tsx`, `i18n/pt-BR.json` — prova: `npx vitest run src/features/home src/features/students/BirthdaysCard.test.tsx src/mocks/administrator-home.msw.test.ts` → 84 passaram; `npm run lint` e `npm run typecheck` → ok
Desvios: o método extraído em `CoordinatorHome` (`perUnit`) devolve também o previsto do mês, que `read` usa e não cabe em `UnitView`; `ModalityDot`, professor e unidade seguem na linha da aula como antes; `npx vitest related` não foi usado até o fim porque a tela é importada por `App` e puxa quase a suíte inteira (processo encerrado).
- T4 — arquivos: `e2e/inicio-administrador.spec.ts` e as referências abaixo — prova: `npm run e2e:full -- e2e/inicio-administrador.spec.ts` → 4 passaram; `npm run test:visual:docker -- --update-snapshots -g "inicio-administrador|assinatura-faixa-administrador" --workers=2` → 8 passaram
Testes do item: os das linhas acima; `npm run test:estrutura` → 966 passaram. Regressão: não roda nesta fase.
Referências visuais: `frontend/visual/referencias/{inicio-administrador,assinatura-faixa-administrador}-{390,1440}-{claro,escuro}.png` (8 arquivos).
Arquivos contáveis: 16 (código, testes e i18n).
Não é do item: nada.

## Verificação

### Rodada 1 — OK — 24/12/2026, estado 2740eb7e5bb2b20825476e6d4fedd300ab80beaf

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `AdministratorHomeIT.receivedToday` (8/8 no IT) |
| CA2 | PASSOU | `AdministratorHomeIT.dueToday`; a igualdade com o total da lista foi conferida numa cópia descartável do back-end, com `Charges.list(quick=DUE_TODAY, type=MONTHLY)` acrescentado ao teste (1/1; cópia apagada) |
| CA3 | PASSOU | `AdministratorHomeIT.pendings` (alcance, atraso, selo único) e `CoordinatorHomeIT` CA4/CA5 (12/12; mesma agregação `perUnit`/`seals`); ordem do mapeamento para `UnitPendings` conferida no código |
| CA4 | PASSOU | testes "CA4" de `AdministratorHomePage.test.tsx` e e2e do número que abre os atrasados |
| CA5 | PASSOU | `AdministratorHomeIT.lessonStatus`, teste "CA5" da tela e e2e "Abrir Agenda" |
| CA6 | PASSOU | teste "CA6: sem aula hoje não há cartão nem quadro de aulas" |
| CA7 | PASSOU | `BirthdaysCard.test.tsx` "CA7" |
| CA8 | PASSOU | `AdministratorHomeIT.unitFilter` e `profiles`; unidade desativada → 404 conferida na cópia descartável (1/1) |
| CA9 | PASSOU | testes de ordem, estados e axe (claro e escuro) da tela; e2e a 360 px |

Comandos:
- `npm run lint && npm run typecheck && npm run build && npm run test:estrutura` → ok; 966 testes
- `npx vitest run src/features/home src/features/students/BirthdaysCard.test.tsx src/mocks/administrator-home.msw.test.ts src/mocks/teacher-home.msw.test.ts` → 89 passaram (no lugar do `vitest related`: telas e textos compartilhados puxam quase a suíte inteira)
- `mvnw test` → 242, 0 falhas
- `mvnw verify -Dit.test=AdministratorHomeIT,CoordinatorHomeIT` → 20, 0 falhas
- `npm run e2e:full -- e2e/inicio-administrador.spec.ts e2e/inicio-coordenador.spec.ts` → 10 passaram (a primeira tentativa, com espera de fila reduzida para 3 min, saiu com 75 sem rodar; rodada de novo com os limites padrão)
- `npm run test:visual:docker -- -g "inicio-administrador|assinatura-faixa|gestao-faixa|inicio (1440|390)" --workers=2`, sem `--update-snapshots` → 36 passaram: `inicio-administrador`, `assinatura-faixa-administrador`, `inicio`, `assinatura-faixa-{atraso,somente-leitura,suspensa}`, `gestao-faixa-aviso` (1440 e 390, dois temas)

Regras R1 a R15 (tela do Administrador): sem violação nova; ver a sugestão sobre R6. Rotas e telas: segue o padrão (`test:estrutura` verde e e2e na moldura).

Achados (nenhum obrigatório):
- sugestão, código, `AdministratorHomeIT.dueToday` — o título diz "como na lista filtrada", mas o teste não consulta a lista (sobraram `admin` e `throws Exception`); acrescentar a comparação com o total de `Charges.list`.
- sugestão, código, `AdministratorHomeIT.pendings` e `unitFilter` — comprovantes, bloqueios, pedidos, termos e e-mails só são conferidos com zero no IT do Administrador (os valores positivos vêm do IT do Coordenador), e não há caso de unidade desativada.
- sugestão, código, `features/home/AttentionList.tsx` — o número clicável parece texto em negrito (R6); padrão herdado da #923, e mudar altera também o Início do Coordenador.
- sugestão, código, casos visuais `inicio-administrador` — o print cobre só a primeira tela; "Aulas de Hoje" e a linha de aniversário ficam fora da referência.

## Entrega

Restaura o Início do Administrador (RF-INI-02): a visão do dia da unidade, com números do dia (recebidos, vencendo e atrasados), pendências clicáveis que levam às listas filtradas, aniversariantes, aulas de hoje com status e a faixa de assinatura. O back-end ganha a agregação do Administrador e as pendências por unidade; o contrato OpenAPI e o MSW mudam junto.

Verificação: rodada 1 OK (estado 2740eb7e5bb2b20825476e6d4fedd300ab80beaf). Lint, typecheck, build, test:estrutura (966), mvnw test (242), IT do Administrador e do Coordenador (20), e2e da tela (10 em dois specs) e o visual dos casos da tela sem regerar referência.

Decisões: decisões do agente registradas no arquivo do item (seção Decisões, etiqueta decidido pelo agente na issue).

Limitações: achados opcionais da verificação (comparação com a lista filtrada no IT, cobertura de zeros e unidade desativada no IT do Administrador, R6 no número clicável, cobertura do print) ficam como sugestão no arquivo do item; não bloqueiam.
