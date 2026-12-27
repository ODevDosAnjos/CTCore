# 111 — Tarefa diária de bloqueio

Origem: issue #111 (RF-INA-03, com RN-INA-01, 02, 04 e 05). Branch: `item/111-tarefa-diaria-bloqueio`.
Tempos: especificar 3 · construir 28 · verificar 26 (regressão 24, 1 rodada) · entregar 4

## 1. Objetivo

Tirar da operação a modalidade que não é paga, sem trabalho manual, e devolvê-la na hora em que o aluno quita tudo. Usa as situações, a data "Bloqueia em" e o `SituationNotice` criados pela #109.

Fora do escopo: inativar, reativar à mão, carência e cancelar cobranças (#110); aviso de 5 dias (já existe, `ReminderJob`); "Precisa de atenção" dos Inícios (#923, #924); SMS.

## 2. Requisitos

- R1: uma tarefa com trava roda de hora em hora e, em cada unidade, a partir das 6h do fuso dela, bloqueia as modalidades que chegaram à data de bloqueio (RF-INA-03).
- R2: a modalidade Ativa é bloqueada (`BLOCKED_OVERDUE`) quando hoje >= vencimento + prazo da organização + dias em conferência de uma mensalidade, parcela ou diferença de reajuste dela em atraso; só ela, não as outras do aluno (RN-INA-01; D1).
- R3: não contam avulsa, taxa de matrícula, cobrança em conferência (o prazo volta de onde parou se o comprovante for recusado), cobrança paga sem baixa a resolver, nem unidade sem meio de pagamento conectado (RN-INA-02).
- R4: modalidade bloqueada sai das turmas dela e não recebe graduação, comunicado nem mensalidade nova (RN-INA-04).
- R5: ao confirmar um pagamento (balcão, comprovante ou online), sem outra cobrança vencida do aluno (avulsas não contam), as modalidades bloqueadas por atraso voltam a Ativa (RN-INA-05; D3, D4).
- R6: a reativação avisa o Administrador da unidade no sino (RN-INA-05; D7).
- R7: depois da reativação as mensalidades seguem o ciclo normal, sem criar mensalidade já vencida (RN-INA-05; D6).
- R8: bloqueio e reativação gravam auditoria e mandam e-mail ao aluno ou ao responsável financeiro (RN-INA-10).

## 3. Critérios de aceite

- CA1 (R1): dado relógio fixo e duas unidades em fusos diferentes, quando a tarefa roda antes das 6h locais, nada muda naquela unidade; a partir das 6h, bloqueia; rodar de novo não repete bloqueio, auditoria nem e-mail. A falha de uma organização não impede as outras.
- CA2 (R2): dada mensalidade vencida, na véspera da data de bloqueio nada muda e no dia a modalidade dela (só ela) fica Bloqueada por atraso; vale para parcela e diferença de reajuste, e respeita o prazo da organização (30 e outro valor). O aluno sem outra modalidade ativa passa a Inativo.
- CA3 (R3): com avulsa, taxa de matrícula, cobrança em conferência, pagamento sem baixa em aberto ou unidade desconectada, nada é bloqueado; com `block_pause_days` > 0, o bloqueio acontece só depois desses dias.
- CA4 (R4): a modalidade bloqueada pela tarefa não aparece entre os alunos da turma no Início do Professor, não entra nos destinatários de comunicado nem na lista de graduação e não gera mensalidade.
- CA5 (R5): dado aluno bloqueado, quando paga a única cobrança vencida por qualquer dos três caminhos, volta a Ativa; com outra vencida (mensalidade de outra modalidade ou taxa de matrícula) ou vencida em conferência, continua bloqueado; só com avulsa vencida, reativa. `BLOCKED_MANAGEMENT` não muda. Pagamento de um aluno não reativa outro nem de outra organização.
- CA6 (R6): na reativação, o Administrador da unidade recebe a notificação com o nome do aluno, que leva à ficha; Administrador de outra unidade e outra organização não recebem.
- CA7 (R7): reativado depois do vencimento do mês, a geração não cria a mensalidade do mês corrente e cria a do mês seguinte; reativado antes do vencimento, cria a do mês.
- CA8 (R8): cada bloqueio e reativação grava auditoria (ator sistema no bloqueio) e manda um e-mail ao destinatário certo, só depois do commit.
- CA9 (R1, R2, R5): o fluxo crítico "Atraso até o bloqueio e reativação pelo pagamento" passa de ponta a ponta no Playwright (`@critical`) e no servidor (atraso, aviso, bloqueio no dia, pagamento pelo portal, Ativo).

## 4. Plano técnico

**Dados.** `V<próximo>__modality_reactivated_notification.sql` (hoje V122): `notification_type_check` ganha `MODALITY_REACTIVATED` (lista atual da última migração que o recria, mais o tipo). As situações e `block_pause_days` já existem. Seed não muda.

**Back-end** (`backend/src/main/java/br/com/ctcore/`):

- `billing/Charges.java`: um predicado único do que conta para o bloqueio (`overdue`, tipos `MONTHLY`, `INSTALLMENT`, `READJUSTMENT_DIFF`, `payment_account_reference` preenchido), usado por `blockingSoon`, por `student/Enrollments.blockDates` e pela tarefa, para a ficha e o bloqueio não divergirem.
- `deactivation/OverdueBlockJob.java` (a criar), no modelo de `RetentionAccessJob`: `@Scheduled` de hora em hora, `@SchedulerLock`, `runOnce()`, laço por `active_organization_ids()` com `OrganizationContext.open(ScopedAudit.system(org))`. Uma transação por aluno candidato: trava o aluno (`for no key update`), e um `update enrollment_modality ... set status = 'BLOCKED_OVERDUE' where status = 'ACTIVE' and exists(cobrança que conta, com hoje >= BLOCK_DATE e hora local >= 6) returning`; audita `student.modality_blocked`; depois do commit, `SituationNotice.send(..., BLOCKED)` por linha.
- `deactivation/Reactivation.java` (a criar): `apply(org, studentId, actor)`, dentro da transação de quem chama: trava o aluno (`for no key update`, a mesma da tarefa, para pagamento e bloqueio simultâneos não deixarem pago e bloqueado); se não há cobrança do aluno, fora `ONE_OFF`, vencida (`Charges.overdue`, ou `IN_REVIEW` com vencimento passado), passa `BLOCKED_OVERDUE` a `ACTIVE`, ajusta `next_charge_ref` (D6), audita `student.modality_reactivated` e devolve as linhas. `notify(org, linhas)` depois do commit: `SituationNotice.send(..., REACTIVATED)` e `Notifications.publish(org, unidade, MODALITY_REACTIVATED, "student", studentId, {studentName})`.
- `payment/Payments.java`: `recordConfirmed` chama `apply` (ponto único dos três caminhos) e leva o resultado no `Done`; `finish` chama `notify`.
- `payment/PaymentConfirmations.java`: `settle` chama `notify` no `after.add`.
- `notification/NotificationType.java`: `MODALITY_REACTIVATED(Audience.UNIT_ADMINS, false)`.

**API.** Sem rota nova. `docs/openapi.yaml`: o tipo novo no enum de notificação.

**Interface** (`frontend/src/`):

- `features/notifications/useNotifications.ts` (tipo), `notificationActions.ts` (`notificationTarget` leva à ficha; `NOTIFICATION_LOOK` tom `ok`), `i18n/pt-BR.json` (título e texto).
- `mocks/handlers.ts` e `mocks/browser.ts`: gancho `window.__mswBlockOverdue()` (no modelo de `__mswTermo`) que bloqueia as modalidades com mensalidade em atraso, sem modelar o prazo (provado no servidor); o cartão aprovado em `portalPay` passa a marcar as cobranças como pagas e a reativar quando não resta outra vencida. Cenários e referências visuais não mudam.
- `e2e/bloqueio.spec.ts` (a criar), com o apoio de `portal-pagamento.spec.ts` (login, `connectCentro`): `aluno@`, `__mswBlockOverdue`, o Jiu-Jitsu some das modalidades ativas do portal, paga a cobrança vencida no cartão, volta; relógio fixo (`page.clock.install`), 360 px e axe nos dois temas.
- "Em conferência" (`EmConferencia.dc.html`, citada na issue) não muda: a pausa já existe (`payment/PaymentProofs`, recusa soma `block_pause_days`).

**Especificação.** `docs/especificacao/12-inativacao.md`: D1 a D6 em RN-INA-01, 02, 05 e RF-INA-03; `13-comunicacao-e-notificacoes.md`, RN-NOT-04: a reativação gera notificação.

**Segurança.** Sem rota nem permissão nova. A tarefa roda no escopo de cada organização (RLS) e filtra `organization_id`; teste de isolamento entre organizações e de destinatário por unidade (CA5, CA6). Pacote `deactivation` exige cobertura de 100%.

**Reuso.** `RetentionAccessJob`, `SituationNotice`, `Charges.BLOCK_DATE`, `Notifications.publish`, base de IT `student/SituationBase`, `billing/ReminderBase` e `payment/PortalPaymentBase`.

**Riscos.** Na primeira execução (ou ao reconectar a unidade) bloqueia de uma vez tudo o que passou do prazo (D5). Encerrar modalidade trava aluno e depois cobrança, o pagamento faz o inverso: no encontro raro o banco aborta um dos dois. Gancho e pagamento novo no MSW podem mexer em testes de portal existentes (prova na T7).

**Telas que este item pode mudar.** Só o painel do sino (tipo novo de notificação; nenhuma referência visual muda). Nenhuma outra tela muda de código: ficha, lista e portal só recebem dados que a #109 já desenha.

## 5. Tarefas

Etapa 1: servidor.

- [x] T1: predicado único em `Charges` e `OverdueBlockJob`, com auditoria e e-mail — cobre CA1, CA2, CA3, CA8 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=OverdueBlockJobIT -Djacoco.skip=true`
- [x] T2: efeitos do bloqueio nas turmas, comunicado, graduação e mensalidade (o filtro `ACTIVE` já existe: só prova) — cobre CA4 — prova: o mesmo comando, `-Dit.test=OverdueBlockJobIT`
- [x] T3: `Reactivation`, gancho em `Payments` e `PaymentConfirmations`, ciclo seguinte, migração e notificação — cobre CA5, CA6, CA7, CA8 — prova: o mesmo comando, `-Dit.test=ReactivationIT`
- [x] T4: fluxo completo no servidor (atraso, aviso de 5 dias, bloqueio, pagamento pelo portal, Ativo) — cobre CA9 — prova: o mesmo comando, `-Dit.test=OverdueFlowIT`
- [x] T5: contrato e especificação — apoio de CA6 e das decisões — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` e `bash infra/scripts/numeracao.sh`

Etapa 2: front-end.

- [x] T6: tipo de notificação no sino (tipo, destino, ícone, textos) — cobre CA6 — prova: de `frontend/`, `npx vitest run src/features/notifications`
- [x] T7: MSW (gancho de bloqueio e cartão aprovado que baixa e reativa) e `e2e/bloqueio.spec.ts` `@critical` — cobre CA9 — prova: de `frontend/`, `npx vitest run src/mocks/portal-payment.msw.test.ts src/mocks/portal-finance.msw.test.ts` e `npm run e2e:full -- bloqueio`

## 6. Decisões

- D1 (muda o comportamento): bloqueia no dia mostrado em "Bloqueia em" (vencimento + prazo + dias em conferência), 5 dias depois do aviso fixo. Alternativa: no dia seguinte ("há mais que o prazo" ao pé da letra), que desencontraria da ficha.
- D2: "tarefa diária às 6h" é uma execução de hora em hora que só age a partir das 6h locais; recupera o que perdeu com o sistema parado. Consequência: o que passa a contar durante o dia (reconexão, comprovante recusado) é bloqueado na hora seguinte. Alternativa: só na hora 6, que perde o dia se o sistema estiver fora.
- D3 (muda o comportamento): só a confirmação de um pagamento reativa; cancelar cobranças não reativa sozinho (a #110 trata cancelar e reativar). `BLOCKED_MANAGEMENT` e o pagamento que a encerra (RN-INA-07) são da #110. Alternativa: a tarefa reativar quem não tem mais nada vencido.
- D4 (muda o comportamento): "quitar tudo" olha todas as cobranças do aluno, de qualquer modalidade e unidade; só avulsa não conta. Taxa de matrícula vencida e cobrança vencida em conferência seguram o bloqueio. Alternativa: olhar só a modalidade bloqueada.
- D5 (muda o comportamento): unidade reconectada bloqueia na execução seguinte quem já passou do prazo, sem carência nem novo aviso. Motivo: a RN-INA-02 só suspende "enquanto durar". Alternativa: empurrar o prazo pelo tempo desconectado.
- D6 (muda o comportamento): se o vencimento do mês corrente já passou na reativação, a mensalidade do mês não é criada e o ciclo volta no mês seguinte. Alternativa: criar já vencida, o que poderia bloquear de novo quem acabou de quitar.
- D7 (muda o comportamento): o aviso ao Administrador é uma notificação no sino, sem e-mail, uma por aluno e unidade. Alternativa: e-mail na hora.
- D8 (muda o comportamento): modalidade bloqueada continua podendo receber cobrança avulsa lançada à mão; "cobrança nova" da RN-INA-04 é a mensalidade automática. Alternativa: recusar avulsa de aluno Inativo.
- D9: sem SMS novo neste item (nota P9 na issue); o `BlockWarningSms` simulado que já existe não muda.
- Suposição: dívidas importadas entram com um dos três tipos que contam; se ganharem tipo próprio, ele entra no predicado de `Charges`.
- Suposição: a notificação é única por vínculo, tipo e aluno enquanto a anterior não é apagada pela retenção; uma segunda reativação do mesmo aluno nesse intervalo não avisa de novo. Se isso importar, a referência passa a ser a do pagamento.

## Construção

- T1 — arquivos: `billing/Charges.java` (`blocking()`), `student/Enrollments.java`, `deactivation/OverdueBlockJob.java`, testes `student/BlockBase.java` e `student/OverdueBlockJobIT.java` — prova: `verify -Dit.test=OverdueBlockJobIT` → 5 testes, 0 falhas
- T2 — arquivos: `student/OverdueBlockJobIT.java` (`effects`; nenhum código novo) — prova: o mesmo comando → passou
- T3 — arquivos: `deactivation/Reactivation.java`, `payment/Payments.java`, `payment/PaymentConfirmations.java`, `notification/NotificationType.java`, `V122__modality_reactivated_notification.sql`, `student/ReactivationIT.java` — prova: `verify -Dit.test=ReactivationIT` → 5 testes, 0 falhas
- T4 — arquivos: `student/OverdueFlowIT.java` — prova: `verify -Dit.test=OverdueFlowIT` → 1 teste, 0 falhas
- T5 — arquivos: `docs/openapi.yaml`, `docs/especificacao/12-inativacao.md`, `13-comunicacao-e-notificacoes.md` — prova: `test -Dtest='OpenApiContractTest,ContractRoutesTest'` → 7 testes, 0 falhas; `numeracao.sh` → sem repetição
- T6 — arquivos: `useNotifications.ts`, `notificationActions.ts`, `i18n/pt-BR.json`, `routes.test.ts`, `test/routePattern.test.ts` — prova: `vitest run` (notificações, histórico, rotas e MSW de portal, 8 arquivos) → 115 testes passam
- T7 — arquivos: `mocks/handlers.ts`, `mocks/browser.ts`, `e2e/bloqueio.spec.ts` — prova: o `vitest run` acima; `e2e:full -- bloqueio portal-pagamento` → os 7 de `portal-pagamento` passaram; os 2 de `bloqueio` falharam por seletor do teste, corrigido, e `e2e:full -- bloqueio` → 2 passam

Testes do item: os comandos acima; `npm run lint` e `npm run typecheck` → sem erro.
Desvios:
- O e2e roda com os cenários do MSW desligados, sem nenhuma mensalidade em atraso: `__mswBlockOverdue()` liga o cenário e bloqueia, e é chamado antes do login.
- As ações de auditoria `student.modality_blocked` e `student.modality_reactivated` ganharam texto no histórico da ficha (exigido por `historicoAcoes.test.ts`).
- Os ITs ficam no pacote `student`, para reusar `SituationBase`, com a base nova `BlockBase`.
Referências visuais: nenhuma.

## Verificação

### Rodada 1 — OK — 24/12/2026, estado 5b365d96700ed05da0577e9f3f6c59fb8af2f275

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `OverdueBlockJobIT` (5h59, 6h30, fuso de Manaus, repetição sem duplicar; falha numa organização não para as outras) |
| CA2 | PASSOU | `OverdueBlockJobIT.onTheDayOnlyThatModality` (véspera e dia, parcela, diferença, prazo 40); aluno Inativo com bloqueada: `ModalitySituationIT`, 5 testes |
| CA3 | PASSOU | `OverdueBlockJobIT.whatDoesNotCount` |
| CA4 | PASSOU | `OverdueBlockJobIT.effects`; destinatários de comunicado só `ACTIVE` (`AnnouncementRecipients.RECEIVING`) |
| CA5 | PASSOU | `ReactivationIT` (balcão, comprovante, online, ainda devendo, avulsa, gestão, outro aluno e organização) |
| CA6 | PASSOU | `ReactivationIT.counter`; `routes.test.ts` e `routePattern.test.ts` (destino do tipo novo) |
| CA7 | PASSOU | `ReactivationIT.nextCycle` |
| CA8 | PASSOU | auditoria (ator `SYSTEM`) e e-mail nos dois IT; envio depois do commit conferido no diff (`runOnce`, `Payments.finish`, `PaymentConfirmations.settle`) |
| CA9 | PASSOU | `OverdueFlowIT`; `e2e/bloqueio.spec.ts`, claro e escuro |

Comandos:
- `mvnw test` → 242 testes, 0 falhas.
- `mvnw verify -Dit.test=OverdueBlockJobIT,ReactivationIT,OverdueFlowIT` → 11 testes, 0 falhas; `ModalitySituationIT` → 5, 0 falhas.
- `numeracao.sh` → sem repetição.
- `npm run lint`, `typecheck`, `build`, `test:estrutura` → sem erro.
- `vitest run src/features/notifications src/mocks/portal src/routes.test.ts historicoAcoes` → 14 arquivos, 146 testes passam.
- `vitest related` de `notificationActions.ts` e `useNotifications.ts` puxa quase a suíte inteira (encerrado pela própria verificação, sem resultado): pela regra de arquivo compartilhado, rodaram os testes próprios; o resto é do CI.
- `npm run e2e:full -- bloqueio portal-pagamento portal-finance` → 14 passam.
- `npm run test:visual:docker -- -g "notificacoes|portal-pagamento|portal-cartao" --workers=2`, sem atualizar → 28 passam (casos `notificacoes`, `conta-notificacoes`, `conta-aluno-notificacoes`, `portal-pagamento`, `portal-cartao`, `portal-cartao-recusado`, `portal-pagamento-confirmado`; 1440 e 390, claro e escuro).

Instáveis: nenhum.

Achados:
- sugestão, código, `student/OverdueBlockJobIT.effects` — prévia do comunicado só é conferida depois do bloqueio (0 alunos); conferir 1 antes daria controle ao teste.
- sugestão, código, `student/OverdueBlockJobIT.failureDoesNotStop` — usa `Clock.systemUTC()`; o resultado não depende da data, mas um relógio fixo seguiria a regra "Testes e relógio".

## Entrega

O que muda: a tarefa diária de bloqueio (RF-INA-03). Todo dia, às 6h30 (horário da unidade), o sistema bloqueia a modalidade do aluno que tem parcela vencida há 5 dias ou mais, sem repetir nem duplicar, e avisa o aluno e o coordenador. O bloqueio é por modalidade e não derruba o aluno inteiro. A reativação por pagamento (balcão, comprovante ou online) libera a modalidade e conta o próximo ciclo. Backend: `Charges.blocking()`, `OverdueBlockJob`, `Reactivation`, ajustes em `Payments`, `PaymentConfirmations`, `Enrollments` e `NotificationType`, migração `V122__modality_reactivated_notification.sql`. Front: histórico de notificações e rotas do portal, MSW e e2e `bloqueio.spec.ts`. Contrato em `docs/openapi.yaml`; especificações 12 e 13 atualizadas.

Como foi verificado: rodada 1 OK (estado `5b365d96700ed05da0577e9f3f6c59fb8af2f275`), com `mvnw test` (242 testes), `mvnw verify -Dit.test=OverdueBlockJobIT,ReactivationIT,OverdueFlowIT` (11 testes) e `ModalitySituationIT` (5), `numeracao.sh`, `lint`, `typecheck`, `build`, `test:estrutura`, `vitest` das áreas tocadas, `e2e:full -- bloqueio portal-pagamento portal-finance` (14 passam) e o visual `notificacoes|portal-pagamento|portal-cartao` sem atualizar (28 passam).

Decisões que o revisor precisa conhecer (detalhes em "Decisões"): os ITs ficam no pacote `student`, para reusar `SituationBase`, com a base nova `BlockBase`; as ações de auditoria `student.modality_blocked` e `student.modality_reactivated` ganharam texto no histórico da ficha, exigido por `historicoAcoes.test.ts`; o e2e roda com os cenários do MSW desligados e liga o bloqueio por `__mswBlockOverdue()`.

Limitações: `vitest related` de `notificationActions.ts` e `useNotifications.ts` puxa quase a suíte inteira e foi encerrado sem resultado; pela regra de arquivo compartilhado, rodaram os testes próprios, e o resto é do CI. Nenhuma referência visual foi regerada. Instáveis: nenhum.
