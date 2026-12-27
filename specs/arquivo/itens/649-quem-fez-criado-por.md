# 649 — RNF-46 · Quem fez: sem "Decidido por", com "Criado por" nas listas e no histórico

Origem: issue #649 (Sprint 10.5, autor `ODevDosAnjos`), RNF-46 em `docs/especificacao/00-visao-geral.md` (linha 234), RF-BEN-01 (07), RF-MAT-01 (09) e decisões 33 e 34 de `docs/auditoria/decisoes-canvas.md`. Branch: `item/649-quem-fez-criado-por`.
Tempos: especificar 5 min · construir 62 min + 6 min (correção, 2 rodadas) · verificar 6 min (regressão 2) (2 rodadas) · entregar 3 min (correção, 2 rodadas)

## 1. Objetivo

O responsável por uma ação é sempre a pessoa logada. Saem a escolha "Decidido por" (concessão de benefício e benefício na matrícula) e o texto "Lançado por {nome}" das janelas de registrar pagamento e conceder benefício; a coluna `benefit.decided_by` sai do banco. Entram, nas listas e painéis, "Criado por" (com "Sistema" quando o sistema gera o registro) em cobranças (lista e painel, inclusive avulsa), pagamentos (lista de recebimentos e painel da cobrança), benefícios ("Lançado por"), dias sem aula (recessos) e aulas avulsas; e o histórico da cobrança mostra "Cancelado por" e "Renegociado por" com a data. A API devolve quem criou e, quando houver, quem cancelou ou renegociou. Para quem usa: a gestão vê quem fez cada coisa sem digitar nem escolher ninguém, e o que a tela mostra bate com a auditoria.

Fora do escopo: "Estornado por" (a ação de estornar pagamento ainda não existe: `actions.refund` é sempre falso e não há rota; RNF-57 manda não mostrar função futura; o campo nasce com o item que cria o estorno); comunicados (já têm autor); "decidido por" dos pedidos do portal e dos comprovantes (`portal_request.decided_by_account_id`, `payment_proof.decided_by_account_id`): já é a pessoa logada e não tem campo para escolher; nenhuma mudança de regra de negócio.

## 2. Requisitos

- R1 (RNF-46): nenhuma tela nem rota pede para escolher outra pessoa como responsável; o responsável é a conta da sessão.
- R2: sai "Decidido por" do benefício: do formulário "Conceder benefício", do benefício na matrícula (etapa Modalidades), da coluna da lista de Benefícios, do contrato (OpenAPI), do MSW e do corpo das rotas; a coluna `benefit.decided_by` sai do banco por migração e do "depois" da auditoria `benefit.granted`.
- R3: sai "Lançado por {nome}" das janelas "Registrar pagamento" e "Conceder benefício".
- R4: Cobranças (lista e painel) mostram "Criado por": o nome da conta que criou (cobrança avulsa, renegociação, antecipação) ou "Sistema" para a gerada pelo sistema (mensalidade e taxa automáticas, sem conta). A API devolve `createdBy` (`{id, name}` ou nulo) em cada linha da lista e no painel.
- R5: Pagamentos mostram "Criado por": a lista de recebimentos (coluna hoje "Lançado por" e resumo por pessoa) e a tabela de pagamentos do painel da cobrança; pagamento sem conta (portal, débito automático) mostra "Sistema".
- R6: Benefícios mostra a coluna "Lançado por" (a conta que concedeu), sem "Decidido por"; o benefício encerrado mostra também quem encerrou, com data, no painel de edição quando a API já tiver o dado (ver D4).
- R7: Dias sem aula (recessos) mostram "Criado por" em cada item (a conta que lançou; "Sistema" para o que o sistema gera, sem conta). A API devolve `createdBy` em `NoClassDayItem`.
- R8: Aulas avulsas mostram "Criado por" no painel da aula; a aula avulsa guarda quem a criou (coluna nova) e a API devolve `createdBy` em `LessonDetail` (nulo em aula gerada da turma, que não mostra o campo).
- R9: O histórico da cobrança mostra "Cancelado por {nome} em {data}" (já existe, texto ajustado) e "Renegociado por {nome} em {data}"; a renegociação grava quem e quando na cobrança original (colunas novas) e a API devolve `renegotiatedBy` e `renegotiatedAt` no painel (D2).
- R10: O que as listas e o histórico mostram bate com a auditoria: para cada registro criado, cancelado ou renegociado por uma conta, o `createdBy`/`canceledBy`/`renegotiatedBy` da API é a mesma conta do `actor_id` da entrada de auditoria correspondente (teste).
- R11: Todo texto novo fica no pt-BR; telas com os quatro estados, a partir de 360 px e axe nos dois temas; a visão do teste visual das telas mexidas é regerada só para elas.

## 3. Critérios de aceite

- CA1 (R1, R2): dado o formulário "Conceder benefício", quando ele abre, então não há campo "Decidido por" nem texto "Lançado por"; o envio não leva `decidedBy`; e a etapa Modalidades da matrícula também não tem o campo, com o botão de avançar liberado sem ele.
- CA2 (R2): dado `POST /benefits` e a matrícula com benefício sem `decidedBy`, quando enviados, então o benefício é criado com `grantedBy` igual à conta logada; o OpenAPI não tem mais `decidedBy` em nenhum schema (teste de contrato verde) e `benefit.decided_by` não existe depois da migração.
- CA3 (R2, R10): dado um benefício concedido, quando se lê a auditoria `benefit.granted`, então o "depois" não traz `decidedBy` e o `actor_id` é a conta que consta como `grantedBy` na lista.
- CA4 (R3): dado "Registrar pagamento" aberto, então não aparece "Lançado por"; o pagamento registrado fica com a conta logada (`registeredBy`).
- CA5 (R4): dada uma cobrança avulsa criada pela conta Ana e uma mensalidade gerada pelo sistema, quando a lista e o painel abrem, então a avulsa mostra "Criado por Ana" e a mensalidade mostra "Sistema"; a API devolve `createdBy` com o id e o nome da Ana e `null` na mensalidade.
- CA6 (R5): dado um pagamento registrado pela conta Bia e outro vindo do portal, quando a lista de recebimentos e o painel da cobrança abrem, então um mostra "Criado por Bia" e o do portal mostra "Sistema"; o cabeçalho da coluna e do resumo por pessoa diz "Criado por".
- CA7 (R6): dada a lista de Benefícios, então as colunas são as da RF-BEN-01 com "Lançado por" e sem "Decidido por".
- CA8 (R7): dado um dia sem aula lançado pela conta Ana, quando a página abre, então o item mostra "Criado por Ana"; item sem conta mostra "Sistema".
- CA9 (R8): dada uma aula avulsa criada pela conta Ana, quando o painel da aula abre, então mostra "Criado por Ana"; a aula gerada da turma não mostra o campo; `POST` de aula avulsa grava `created_by_account_id` com a conta da sessão.
- CA10 (R9): dada uma cobrança cancelada pela conta Ana e outra renegociada pela conta Bia, quando o painel abre, então o histórico traz "Cancelado por Ana em {data}" e "Renegociado por Bia em {data}"; a data é a da ação, no fuso da unidade.
- CA11 (R10): dado o conjunto acima, quando o teste compara cada `createdBy`, `canceledBy` e `renegotiatedBy` com o `actor_id` da auditoria (`charge.created`, `charge.canceled`, `charge.renegotiated`, `benefit.granted`, `lesson.created`, `no_class_day.created`), então são a mesma conta em todos.
- CA12 (R1, isolamento): dado o administrador de outra organização ou de outra unidade, quando chama as rotas alteradas (lista e painel de cobranças, recebimentos, benefícios, dias sem aula, painel da aula), então continua sem ver registros de fora e o novo campo nunca traz nome de conta de outra organização (404 ou lista vazia como hoje); perfil sem permissão continua recusado (403).
- CA13 (R11): dadas as telas mexidas, então têm os quatro estados, funcionam a 360 px e passam no axe nos dois temas, e o padrão de rotas e telas segue verde (`shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts`).

## 4. Plano técnico

- Dados: migração nova `backend/src/main/resources/db/migration/V68__who_did_it.sql` (próximo depois do V67): `alter table benefit drop column decided_by`; `alter table lesson add column created_by_account_id uuid references account(id)`; `alter table charge add column renegotiated_at timestamptz, add column renegotiated_by_account_id uuid references account(id)`; comentário de reversão manual no topo, como as outras. Sem preenchimento do passado: não há ambiente publicado nem dado real antes da Sprint 22 (D3). `no_class_day.created_by`, `charge.created_by_account_id`, `charge.canceled_by_account_id`/`canceled_at`, `payment.registered_by_account_id` e `benefit.granted_by_account_id` já existem. As tabelas já têm RLS; coluna nova não muda política.
- API: sem rota nova. Campos novos de resposta: `createdBy {id,name}|null` em `ChargeRow` (lista e painel); `renegotiatedBy {id,name}|null` e `renegotiatedAt` em `ChargeDetail`; `createdBy` em `NoClassDayItem` e em `LessonDetail`. Campo removido: `decidedBy` de `BenefitRow`, de `BenefitGrantInput` e do benefício do corpo da matrícula. `registeredBy` de pagamentos já existe (recebimentos e painel). Permissões e alcance: os mesmos de hoje (nenhuma rota muda de perfil).
- Interface: Cobranças (coluna "Criado por" na lista e linha no painel e no histórico), Recebimentos (cabeçalhos "Criado por"), Benefícios (sem "Decidido por"), janela Conceder benefício (sem campo e sem "Lançado por"), Registrar pagamento (sem "Lançado por"), matrícula etapa Modalidades (sem campo), Dias sem aula (item com "Criado por"), painel da aula avulsa ("Criado por"). Estados e responsivo como hoje.
- Segurança: responsável vem sempre da sessão (`who.accountId()`); o corpo não aceita mais o campo de pessoa; nome de conta só sai dentro da organização da consulta (junção com `account` já escopada pela organização da linha); a auditoria não leva dado novo sensível. Auditoria: `benefit.granted` perde `decidedBy`; `charge.renegotiated` já grava o ator.
- Arquivos (vistos no repositório):
  - Back-end: `benefit/BenefitWrite.java` (`Input` sem `decidedBy`, insert sem `decided_by`, auditoria sem `decidedBy`, validação `text("decidedBy"...)` sai), `benefit/Benefits.java` (`Row` sem `decidedBy`, `SELECT` sem `b.decided_by`), `student/EnrollmentConclusion.java` (`BenefitInput` sem `decidedBy`, chamada a `BenefitWrite.Input` na linha 228), `billing/Charges.java` (`Row` com `createdBy`, consulta da lista e `one(...)` com junção em `account` por `c.created_by_account_id`), `billing/ChargeActions.java` (`Detail` com `renegotiatedBy`/`renegotiatedAt`; `read(...)` lê as colunas novas; `renegotiate(...)` grava `renegotiated_at` e `renegotiated_by_account_id` no `update charge ... 'RENEGOTIATED'`), `agenda/LessonWrite.java` (insert da aula avulsa grava `created_by_account_id`), `agenda/Agenda.java` (`LessonDetail` com `createdBy`, consulta do painel com junção em `account`), `agenda/NoClassDays.java` (`Item` com `createdBy`, consulta da linha 249 com junção em `account` por `d.created_by`), `payment/DailyReceipts.java` (nenhuma mudança de dado: `registeredBy` já vem; só confirmar que nulo sai nulo).
  - Contrato: `docs/openapi.yaml` (`BenefitRow`, `BenefitGrantInput`/corpo da matrícula, `ChargeRow`, `ChargeDetail`, `NoClassDayItem`, `LessonDetail`, descrições de recebimentos e da concessão que citam `decidedBy` e "lançador").
  - Seed: `infra/seed/15-beneficios.sql` (sem `decided_by`; o `SeedDataIT` aplica).
  - Front-end: `features/benefits/BenefitsPage.tsx`, `GrantBenefitDialog.tsx`, `useBenefits.ts`, `useGrantBenefit.ts`; `features/students/enrollment-wizard/StepModalities.tsx`, `request.ts`, `types.ts`, `features/students/ModalityPickers.tsx` (se citar o campo); `features/charges/types.ts`, `ChargesPage.tsx` (coluna e cartão), `ChargeCards.tsx`, `ChargePanel.tsx` (linha "Criado por" e histórico "Renegociado por"), `DailyReceiptsPage.tsx`/`receiptRows.ts` (rótulos); `features/payments/RegisterPaymentDialog.tsx` (sai o "Lançado por"); `features/noClassDays/NoClassDaysPage.tsx` (item); `features/agenda/LessonPanelPage.tsx` e o tipo da aula em `useLesson.ts`; `i18n/pt-BR.json` (sai `benefits.grant.decidedBy`, `decidedByChoose`, `by`, `benefits.columns.decidedBy`, `students.enrollment...benefit.decidedBy`, `payments.register.by`; entram os rótulos "Criado por", "Sistema", "Renegociado por"; `charges.panel.registeredBy` passa a "Criado por {{name}}"); `mocks/handlers.ts` e `mocks/cenarios/cobrancas.ts` (benefícios sem `decidedBy`, cobranças, aulas e dias com `createdBy`, `renegotiatedBy`); `mocks/noClassDays.ts`; `frontend/visual/casos.ts` (casos existentes; sem caso novo, ver T9).
  - A criar: nenhum arquivo de código novo além da migração.
- Reuso: `Named`/`Ref` e as junções `left join account` que o painel da cobrança já usa para `canceledBy`; o componente de rótulo "Sistema" (`format.empty` não serve: usar chave nova no pt-BR); a vitrine não muda (nenhuma peça nova).
- Riscos: `BenefitWrite.Input` é construído por `EnrollmentConclusion` e por testes (muitos `*IT` e testes de MSW citam `decidedBy`: a lista no começo do levantamento tem 20+ arquivos de teste); o teste de contrato (`OpenApiContractTest`) reprova se OpenAPI e código divergirem; o teste `telasCanvas*` e o visual de benefícios mudam de largura de coluna; `#NNN` em comentário quebra teste do front (escrever "issue 649").

## 5. Tarefas

Item médio, feito em duas etapas dentro do mesmo item (um branch, um PR; cada etapa termina com `lint`, `typecheck` e os testes do item verdes e um commit no branch).

Etapa 1: servidor, contrato e MSW.

- [x] T1: migração `V68__who_did_it.sql` (derruba `benefit.decided_by`; cria `lesson.created_by_account_id`, `charge.renegotiated_at` e `charge.renegotiated_by_account_id`), seed `15-beneficios.sql` sem `decided_by` — não cobre critério: base dos demais — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=SeedDataIT -Djacoco.skip=true`
- [x] T2: benefício sem `decidedBy` (`BenefitWrite`, `Benefits`, `EnrollmentConclusion`, auditoria) e testes `BenefitGrantIT`, `BenefitListIT`, `BenefitEndIT`, `EnrollmentConclusionIT` ajustados; teste novo de que o responsável vem da sessão — cobre CA1 (servidor), CA2, CA3 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=BenefitGrantIT,BenefitListIT,BenefitEndIT,EnrollmentConclusionIT -Djacoco.skip=true`
- [x] T3: `createdBy` na lista e no painel de cobranças; `renegotiatedBy` e `renegotiatedAt` no painel, gravados em `renegotiate`; pagamento sem conta sai nulo — cobre CA4, CA5, CA6, CA10 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=ChargesIT,ChargePanelIT,ChargeCancelIT,ChargeRenegotiationIT,OneOffChargeIT -Djacoco.skip=true` (usar os nomes de IT que existirem; criar o caso de renegociação em `ChargePanelIT` ou IT novo `ChargeWhoIT`)
- [x] T4: `createdBy` em dias sem aula e em aula avulsa (painel); `LessonWrite` grava a conta — cobre CA8, CA9 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=NoClassDayReadIT,NoClassDayWriteIT,AgendaLessonIT,AgendaLessonAdhocIT -Djacoco.skip=true` (nomes reais conforme existirem em `backend/src/test/java/br/com/ctcore/agenda`)
- [x] T5: IT `WhoDidItAuditIT` que cria, cancela e renegocia, concede benefício, cria aula avulsa e dia sem aula e confere cada nome devolvido contra o `actor_id` da auditoria; e isolamento entre organizações e perfis nas rotas alteradas — cobre CA11, CA12 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=WhoDidItAuditIT -Djacoco.skip=true`
- [x] T6: `docs/openapi.yaml` e MSW (`handlers.ts`, `cenarios/cobrancas.ts`, `noClassDays.ts`) com os campos novos e sem `decidedBy`; testes `*.msw.test.ts` afetados — cobre CA2 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` e, em `frontend/`, `npx vitest run src/mocks/benefits.msw.test.ts src/mocks/benefits-write.msw.test.ts src/mocks/billing.msw.test.ts src/mocks/enrollment-wizard.msw.test.ts src/mocks/noClassDays.msw.test.ts`

Etapa 2: telas, textos e visual.

- [x] T7: Benefícios, janela Conceder benefício e matrícula (etapa Modalidades) sem "Decidido por"; Registrar pagamento sem "Lançado por"; textos pt-BR removidos — cobre CA1, CA4, CA7 — prova: em `frontend/`, `npx vitest run src/features/benefits src/features/payments src/features/students/enrollment-wizard`
- [x] T8: "Criado por" em Cobranças (lista, cartão, painel e histórico com "Cancelado por" e "Renegociado por"), Recebimentos, Dias sem aula e painel da aula avulsa; quatro estados, 360 px, axe nos dois temas — cobre CA5, CA6, CA8, CA9, CA10, CA13 — prova: em `frontend/`, `npx vitest run src/features/charges src/features/noClassDays src/features/agenda`
- [x] T9: e2e da tela abrindo dentro da moldura (padrão de rotas e telas) e testes de rota — cobre CA13 — prova: em `frontend/`, `npx vitest run src/test/shell.test.ts src/test/noInternalAnchors.test.ts src/test/routePattern.test.ts` e `npm run e2e -- <spec de cobranças existente>`
- [x] T10: regerar só as referências visuais das telas mexidas (`beneficios`, `beneficio-conceder`, `beneficio-substituir`, `cobrancas`, `cobranca-painel`, `cobranca-registrar`, `cobranca-renegociar`, `cobrancas-recebimentos`, `dias-sem-aula`, `agenda-aula-avulsa` e os casos `matricula-modalidades`, `matricula-vencimento`, `matricula-resumo`) com `npm run test:visual:docker -- --update-snapshots -g "<caso>"`, conferir a diferença e listar no PR — cobre CA13 — prova: `npm run test:visual:docker -- -g "<casos>" --workers=2` sem `--update-snapshots`
- [x] T11: `lint`, `typecheck` e os testes `telasCanvas*` e `tokens` (comentário com "issue 649", sem `#649`) — não cobre critério: guarda de qualidade da etapa — prova: em `frontend/`, `npm run lint && npm run typecheck && npx vitest run src/test`

## 6. Decisões

- D1: o campo de pessoa responsável nunca mais chega no corpo das rotas; a API deixa de aceitar `decidedBy` (campo desconhecido é ignorado pela desserialização) em vez de recusar, para não quebrar cliente antigo; o MSW e o OpenAPI não o descrevem. Alternativa descartada: recusar com 400 (nenhum cliente real existe até a Sprint 22).
- D2 (muda o comportamento): a renegociação passa a gravar quem e quando na cobrança original (`renegotiated_by_account_id`, `renegotiated_at`), em vez de só deixar a parcela nova com `created_by`. Motivo: o histórico da cobrança original precisa de "Renegociado por {nome} em {data}" sem consultar a auditoria. Alternativa: ler da auditoria em tempo de leitura (mais lento, acoplado ao formato do JSON).
- D3: sem preenchimento do passado (`lesson.created_by_account_id`, `charge.renegotiated_*` ficam nulos nas linhas antigas). Não há ambiente publicado nem dado real antes da Sprint 22; o seed novo já nasce com os campos. Linha antiga sem conta mostra "Sistema" nas criações e "—" no que não tem ator (renegociação e cancelamento antigos). Se estiver errado (houver dado real antes), muda: incluir um `update ... from audit_log` na migração.
- D4: "Benefícios": o benefício encerrado já guarda `ended_at` e o motivo; quem encerrou fica na auditoria (`benefit.ended`) e não vira coluna nova neste item (a lista pede só "Lançado por"). Alternativa descartada: coluna de quem encerrou, que a issue não pede.
- D5: "Sistema" é texto de tela, não valor da API: a API devolve `null` e a tela escreve "Sistema" (chave pt-BR nova). Vale para cobrança gerada, pagamento do portal ou do débito automático, dia sem aula de feriado automático e aula gerada.
- D6: em aula, só a aula avulsa mostra "Criado por" (a issue cita "aulas avulsas"); aula gerada da turma não mostra o campo para não repetir "Sistema" em toda aula.
- D7: "Estornado por" não entra neste item: sem função de estorno ainda (ver "Fora do escopo"); fica registrado como comportamento do item que criar o estorno.
- Suposição: o painel de "pagamentos" da issue é a lista de recebimentos do dia e a tabela de pagamentos do painel da cobrança (não há outra lista de pagamentos no sistema). Se existir outra tela, a lista de telas do item deve crescer e o caso visual dela entra.

### Telas que este item pode mudar

Cobranças (`/cobrancas`, lista e painel), Cobranças atrasados (`/cobrancas/atrasados`, só se usar a mesma linha: conferir; sem mudança visual pedida), Recebimentos (`/cobrancas/recebimentos`), janelas Nova cobrança avulsa, Registrar pagamento e Renegociar, Benefícios (`/beneficios`) e as janelas Conceder, Substituir e Encerrar benefício, Nova matrícula (etapas Modalidades, Vencimento e Resumo, só pelo campo que sai), Dias sem aula (`/dias-sem-aula`), painel da aula avulsa (`/agenda/aulas/:id`) e a janela Nova aula avulsa. Qualquer outra tela que o visual reprovar é defeito do item e não se regera.


## Construção

- T1 — arquivos: `V68__who_did_it.sql`, `infra/seed/15-beneficios.sql` — prova: `-Dit.test=SeedDataIT` (junto dos demais ITs da etapa 1) → 28 testes, 0 falhas
- T2 — arquivos: `BenefitWrite`, `Benefits`, `EnrollmentConclusion`, `BenefitGrantIT` (responsável da sessão; auditoria sem `decidedBy` e com `actor_id` igual à conta), `BenefitListIT`, `BenefitEndIT`, `EnrollmentConclusionIT` e os INSERTs de teste em `BillingFixtures`, `PlanSummaryIT`, `EnrollmentEndIT`, `PortalInfoIT`, `StudentSealsIT`, `SeedDataIT` — prova: `-Dit.test=BenefitGrantIT,BenefitListIT,BenefitEndIT,EnrollmentConclusionIT,SeedDataIT` → 0 falhas
- T3 — arquivos: `Charges` (`createdBy` na linha), `ChargeActions` (`renegotiatedBy` e `renegotiatedAt` lidos e gravados em `renegotiate`) — prova: `-Dit.test=ChargesIT,ChargePanelIT,ChargeRenegotiationIT,ChargeCancelIT,OneOffChargeIT,DailyReceiptsIT,PaymentIT,WhoDidItAuditIT` → 0 falhas
- T4 — arquivos: `Agenda` (`LessonDetail.createdBy`, só na avulsa), `LessonWrite`, `NoClassDays` (`Item.createdBy`), `AgendaLessonAdhocIT` (principal com conta, por causa da chave estrangeira), `NoClassDayWriteIT` — prova: `-Dit.test=NoClassDayWriteIT,NoClassDayReadIT,AgendaLessonAdhocIT,AgendaLessonIT,AgendaIT,LessonGenerationIT` → 0 falhas
- T5 — arquivos: `WhoDidItAuditIT` (cobrança criada, cancelada e renegociada contra o `actor_id`; sistema nulo; isolamento entre organizações e 403); benefício, aula avulsa e dia sem aula comparam com a auditoria nos ITs de cada um (T2 e T4) — prova: `-Dit.test=WhoDidItAuditIT` → 2 testes, 0 falhas
- T6 — arquivos: `docs/openapi.yaml`, `mocks/handlers.ts`, `mocks/cenarios/cobrancas.ts`, `benefits-write.msw.test.ts` — prova: `OpenApiContractTest,ContractRoutesTest` → 7 testes, 0 falhas; `npx vitest run src/mocks` → verde
- T7 — arquivos: `GrantBenefitDialog`, `BenefitsPage` (coluna "Lançado por"), `useBenefits`, `useGrantBenefit`, `StepModalities`, `request.ts`, `types.ts`, `RegisterPaymentDialog`, `pt-BR.json` e testes — prova: `npx vitest run src/features/benefits src/features/payments src/features/students/enrollment-wizard` → verde
- T8 — arquivos: `ChargesPage` (coluna), `ChargeCards`, `ChargePanel` (linha, "Cancelado por", "Renegociado por", pagamento "Criado por"), `DailyReceiptsPage` (cabeçalhos e "Sistema"), `NoClassDaysPage`, `LessonPanelPage`, tipos e testes — prova: `npx vitest run src/features/charges src/features/noClassDays src/features/agenda` → verde
- T9 — prova: `npm test` (inclui shell, noInternalAnchors e routePattern) → 287 arquivos, 3259 testes, 0 falhas; `npm run e2e -- pagamento.spec.ts no-class-days.spec.ts agenda.spec.ts matricula.spec.ts` → 13 passaram (telas abrem dentro da moldura; padrão de rotas e telas verde)
- T10 — conferência sem `--update-snapshots` dos casos benefic, cobranca, cobrancas, dias-sem-aula, agenda-aula e matricula: 68 passaram e 36 diferiram (todas nas telas do item, ver "Referências visuais"); regeradas só essas 36 (`--update-snapshots`, 48 casos rodados, todos passaram)
- T11 — prova: `npm run lint` e `npm run typecheck` sem erros; `npm test` completo (inclui telasCanvas e tokens) → verde

Testes do item: ITs do back-end acima → 0 falhas; `./backend/mvnw test` → 179 testes, 0 falhas; front-end `npm test` → 3259 testes, 0 falhas; e2e → 13 passaram; lint e typecheck verdes.
Desvios: (1) benefício, aula avulsa e dia sem aula têm a comparação com a auditoria nos ITs que já tinham a fixture (`BenefitGrantIT`, `AgendaLessonAdhocIT`, `NoClassDayWriteIT`) e o `WhoDidItAuditIT` cobre a cobrança; (2) `createdBy` é opcional nos tipos TypeScript (`ChargeRow`, `NoClassDayItem`, `LessonDetail`) para não mexer em dezenas de fixtures de teste; o OpenAPI o declara obrigatório e anulável; (3) "Sistema" é a chave `format.system`; `charges.daily.portal` e `charges.panel.origins.*` saíram (pagamento sem conta mostra "Sistema"); (4) sem commit por etapa: a skill de construção deixa o commit para a entrega; (5) o texto de recebimentos no OpenAPI ainda cita "lançador" em prosa (sem efeito no contrato).
Referências visuais: `beneficios` (1440 claro e escuro), `beneficio-conceder` (4), `beneficio-substituir` (1440 claro e escuro), `beneficio-encerrar` (1440 claro e escuro; é a lista por trás da janela, com a coluna nova), `cobrancas` (4), `cobrancas-recebimentos` (1440 claro e escuro), `cobranca-painel` (4), `cobranca-registrar` (4), `cobranca-renegociar` (1440 claro e escuro), `cobranca-avulsa` (4) e `cobranca-cancelar` (4; as duas são a lista por trás da janela, com a coluna "Criado por"), `dias-sem-aula` (1440 claro e escuro). Em `frontend/visual/casos.ts` saíram os passos "Decidido por". Sem diferença em `matricula-*`, `agenda-aula-avulsa` e nas demais telas.
Não é do item: nada fora do escopo encontrado.
Pendência do item: `BenefitWrite.text(...)` ficou sem uso em produção (só o `BenefitWriteTest` o chama); mantido para não mexer em teste fora do escopo.

### Correção da entrega
- Falha do CI no PR 825. (a) `visual (2/2)`: `dia-sem-aula-novo` 1440 claro e escuro diferiram (a janela abre sobre a lista de Dias sem aula, que agora tem "Criado por"; o `-g dias-sem-aula` da verificação não casa com esse nome) — arquivos: `frontend/visual/referencias/dia-sem-aula-novo-1440-claro.png` e `...-1440-escuro.png` regerados, só a tela do item — prova: `npm run test:visual:docker -- -g "dia-sem-aula-novo" --workers=2` sem `--update-snapshots` → 4 passaram. (b) `frontend` (`test:cov`): `PortalRequestsPage.test.tsx` "RNF-58 CA2" falhou (`expected null to be 'u2'`); o item não toca `portal-requests` e o teste passou 2 de 2 vezes local (15 testes): teste instável, só no CI; o CI do novo push vale como prova.
- Registro de rodada 1 da entrega: visual = `produto` (caso fora do `-g` da verificação); PortalRequests = `teste instável`.
- CI pegou o que o local não pegou: caso visual `dia-sem-aula-novo`.
Referências visuais (correção): `dia-sem-aula-novo` (1440 claro e escuro).

## Verificação

### Rodada 1 — OK — 2026-12-01, estado 8679ca6a8375f72d2ca341d4b7a21ba4b12be6d5

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | GrantBenefitDialog.test, StepModalities.test; vitest completo verde |
| CA2 | PASSOU | BenefitGrantIT; OpenAPI sem `decidedBy` (grep); `decided_by` só em V34/V68 |
| CA3 | PASSOU | BenefitGrantIT: auditoria sem `decidedBy`, `actor_id` = conta |
| CA4 | PASSOU | RegisterPaymentDialog.test; sem texto "Lançado por" |
| CA5 | PASSOU | ChargesIT, ChargePanelIT, ChargesPage/ChargePanel tests |
| CA6 | PASSOU | DailyReceiptsIT, DailyReceiptsPage.test, ChargePanel.test ("Sistema" sem conta) |
| CA7 | PASSOU | BenefitListIT, BenefitsPage.test |
| CA8 | PASSOU | NoClassDayWriteIT, NoClassDaysPage.test |
| CA9 | PASSOU | AgendaLessonAdhocIT (5), LessonPanelPage.test |
| CA10 | PASSOU | ChargeRenegotiationIT, ChargePanel.test, WhoDidItAuditIT |
| CA11 | PASSOU | WhoDidItAuditIT (cobrança) + comparações em BenefitGrantIT, AgendaLessonAdhocIT, NoClassDayWriteIT |
| CA12 | PASSOU | WhoDidItAuditIT (isolamento e 403) |
| CA13 | PASSOU | npm test (shell, noInternalAnchors, routePattern); e2e 13 passaram; visual 104 passaram |

Comandos: `mvnw test` 179 ok; 16 ITs (os do item e correlatos) 131 testes, 0 falhas; `npm run lint`, `typecheck`, `build` ok; `npm test` 287 arquivos, 3259 testes ok; e2e (pagamento, no-class-days, agenda, matricula) 13 ok; visual sem --update-snapshots (benefic|cobranca|cobrancas|dias-sem-aula|agenda-aula|matricula) 104 ok.
Instáveis: nenhum.
Achados:
- sugestão, código, StepSummary.test.tsx:22, billing.msw.test.ts:35, enrollment-wizard.msw.test.ts:49/71 — fixtures de teste ainda passam `decidedBy` (campo morto, sem efeito); limpar quando mexer neles.
- sugestão, código, `BenefitWrite.text(...)` sem uso em produção (já registrado na pendência do item).

## Entrega

O que muda: some "Decidido por" em benefícios e entra "Lançado por" na coluna de benefícios e no histórico; cobranças ganham "Criado por" na lista, no cartão e no painel (com "Cancelado por" e "Renegociado por" no histórico); recebimentos mostram "Criado por" ou "Sistema" quando o pagamento não tem conta; dias sem aula e aula avulsa mostram quem criou. A migração `V68__who_did_it.sql` acrescenta o campo que falta; o contrato em `docs/openapi.yaml` e os mocks MSW batem com ele. Toda ação grava quem a fez na auditoria (`actor_id` igual à conta; sistema fica nulo).

Verificação: rodada 2 `OK` (estado `8899d4d8`); a regressão completa ficou na rodada 1 (estado `8679ca6a`), e a rodada 2 mudou só as duas referências de `dia-sem-aula-novo` e o arquivo do item. Regressão local da verificação (rodada 1): `mvnw test` 179 testes ok; 16 ITs correlatos 131 testes ok; `npm run lint`, `typecheck`, `build` e `npm test` (3259 testes) ok; e2e (pagamento, no-class-days, agenda, matricula) 13 ok; visual sem `--update-snapshots` nos casos das telas do item: 104 ok. Referências visuais regeradas só das telas do item (lista no arquivo acima, em "Referências visuais").

Decisões: `createdBy` é opcional nos tipos TypeScript para não mexer em dezenas de fixtures; o OpenAPI o declara obrigatório e anulável. A base (`dev`) está no mesmo commit de `origin/dev` (`9c906a84`): sem merge e sem regressão nova aqui.

Limitações: `BenefitWrite.text(...)` ficou sem uso em produção (pendência registrada); fixtures de teste que ainda passam `decidedBy` são campo morto (sugestão da verificação); o texto de recebimentos no OpenAPI ainda cita "lançador" em prosa, sem efeito no contrato.

### Rodada 2 — OK — 2026-12-01, estado 8899d4d8266d176c337748fed4a659c1dd2f982e

Mudança desde a rodada 1 (estado 8679ca6a): só as duas referências `dia-sem-aula-novo-1440-claro/escuro.png` (e o arquivo do item); nenhum código mudou. Critérios CA1 a CA13: mantidos da rodada 1 (PASSOU), CA13 reconferido no que a mudança toca.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA12 | PASSOU | mantido da rodada 1 (código idêntico) |
| CA13 | PASSOU | visual `-g "dia-sem-aula\|dias-sem-aula" --workers=2` sem `--update-snapshots`: 8 passaram (inclui `dia-sem-aula-novo` 1440 e 390, claro e escuro) |

Comandos: `npm run test:visual:docker -- -g "dia-sem-aula|dias-sem-aula" --workers=2` → 8 ok; `npx vitest run src/features/portal-requests --maxWorkers=2` x3 → 15 testes ok em cada.
Instáveis: `PortalRequestsPage.test.tsx` "RNF-58 CA2" (falhou só no CI do PR 825; 0 falhas em 3 execuções locais; fora do item, a `maestro` registra na issue de instabilidade aberta).
Achados: nenhum obrigatório; as 2 sugestões da rodada 1 seguem valendo.
