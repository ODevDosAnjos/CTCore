# 1057 — Conferir: lembrete de cobrança de menor pode ir para o e-mail do aluno (RN-COB-18)

Origem: issue #1057. Branch: `item/1057-lembrete-menor-email`.
Tempos: especificar 2 · construir 8 · verificar 9 (regressão 6, 1 rodada) · entregar 2

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Garantir que lembrete, aviso de cobrança, recibo e SMS de cobrança de um aluno menor nunca saiam para o e-mail ou telefone dele, e sim para o responsável financeiro (RN-COB-18, RN-RSP-02, dados de menor).

Resultado da conferência pedida pela issue: responsável pagador **sem conta** não existe (`guardian.account_id` e `account.email` são `not null`, V29 e V6). Mas o caso é **possível** por outro caminho: cobrança com `charge.payer_guardian_id` nulo cujo aluno hoje é menor (cobrança gerada com o aluno registrado como adulto, depois o nascimento é corrigido; renegociação e reajuste copiam o nulo). Aí o `coalesce(ga.email, s.email)` e o telefone caem no aluno.

Fora do escopo: nome e CPF impressos no recibo PDF (funções do banco, V85); quem recebe cobrança de aluno **adulto**; comunicados; dados já gravados em `charge` (sem migração).

## 2. Requisitos

- R1: lembretes (automáticos, manual e aviso de bloqueio por e-mail e SMS) e o aviso de cobrança nova ou de diferença de reajuste de aluno menor vão só para o responsável financeiro; sem ele, não sai nada e o histórico registra o motivo que já existe (`NO_ADDRESS`, `NO_PHONE`).
- R2: o e-mail de recibo do pagamento e o de pagamento recusado de aluno menor nunca vão para o e-mail do aluno. O recusado continua indo primeiro para a conta que iniciou o pagamento, e o recibo online também.
- R3: no menor, o destinatário é o responsável financeiro **de hoje**, não o gravado na cobrança (D1).
- R4: o que a gestão vê como pagador (gaveta da cobrança, janela "Registrar pagamento" e Em atraso, com o telefone) é a mesma pessoa que recebe (D2).
- R5: aluno adulto não muda: responsável gravado na cobrança ou, sem ele, o próprio aluno.

## 3. Critérios de aceite

"Menor sem pagador gravado" é: aluno menor com e-mail e telefone próprios, responsável financeiro ligado e cobrança aberta com `payer_guardian_id` nulo.

- CA1 (R1): dado o menor sem pagador gravado, quando rodam o aviso de cobrança nova, o lembrete automático, o aviso de bloqueio (e-mail e SMS) e o envio manual, então os e-mails vão ao e-mail da conta do responsável, o SMS ao telefone dele, e nenhum e-mail ou SMS vai ao aluno.
- CA2 (R1): dado um menor com e-mail e telefone, sem responsável nenhum (estado forçado no banco) e cobrança sem pagador, quando os mesmos envios rodam, então nenhuma mensagem sai e o histórico traz `SKIPPED` com `NO_ADDRESS` (e-mail) e `NO_PHONE` (SMS).
- CA3 (R2): dado o menor sem pagador gravado, quando a gestão registra o pagamento com "enviar recibo" ou um pagamento é recusado sem conta iniciadora, então o e-mail vai ao responsável financeiro e não ao aluno.
- CA4 (R3): dado um menor cuja cobrança guarda o responsável A e o financeiro hoje é B, quando sai o lembrete ou o recibo, então vai para B, e A não recebe.
- CA5 (R4): dado o menor sem pagador gravado, quando a gestão abre a cobrança e a lista Em atraso, então o pagador é o responsável (`kind` `GUARDIAN`, nome, e-mail na gaveta, telefone na lista).
- CA6 (R5): dado um aluno adulto, com ou sem responsável gravado na cobrança, então destinatário e pagador exibido são os de hoje (testes existentes de `ReminderJobIT`, `ChargeNoticeIT`, `ReceiptEmailIT`, `ChargePanelIT` e `OverdueChargesIT` seguem verdes sem mudar asserção).

## 4. Plano técnico

- Dados: não muda (sem migração; a resolução é na leitura).
- API: rotas e esquema não mudam; muda só o valor de `payer` em `GET` da cobrança e de Em atraso. OpenAPI e MSW não mudam.
- Interface: nenhum arquivo do front. Telas que este item pode mudar: gaveta da cobrança, janela "Registrar pagamento" e Financeiro › Em atraso (só o dado vindo do servidor; nenhuma referência visual muda).
- Segurança: dado de menor (LGPD). A subconsulta do responsável filtra `organization_id`, além do RLS. Sem rota, permissão ou auditoria novas; nenhum endereço ou telefone em log.
- Arquivos a alterar:
  - `backend/src/main/java/br/com/ctcore/billing/Charges.java`: dois fragmentos SQL públicos ao lado de `today(unit)`: `minor(charge, student)` (idade em `:now` no fuso de `charge.unit_id`, mesma conta de 18 anos do `PayerEmail`) e `payerGuardian(charge, student)` (menor: `student_guardian` com `financial`; adulto: `charge.payer_guardian_id`). Destinatário: `left join guardian g ... g.id = payerGuardian`; e-mail `case when minor then ga.email else coalesce(ga.email, s.email) end`; telefone `case when minor or g.id is not null then g.phone else s.phone end`. O `minor` impede o retorno ao aluno mesmo sem responsável.
  - `billing/ReminderSender.send`, `billing/ChargeNoticeJob.notice`, `billing/BlockWarningSms.send`: usar os fragmentos e passar `:now` do `Clock`.
  - `payment/Payments.recordConfirmed` (e-mail do recibo) e `payment/PaymentConfirmations.refuse` (e-mail de recusa).
  - `billing/ChargeActions.read` (o `Payer` e o `payerEmail`) e `billing/OverdueCharges.list` (nome e telefone).
- Arquivo a criar: `backend/src/test/java/br/com/ctcore/billing/MinorRecipientIT.java` (estende `ReminderBase`, relógio fixo).
- Reuso: `Charges.today`, `BillingFixtures.student/guardian/oneOff` (`oneOff` já grava sem pagador), `ReminderBase.job/mails/history`.
- Riscos: consulta que passa a exigir `:now` e não o recebe falha no IT; cobrança de adulto mudar de destinatário (coberto pelo CA6).

## 5. Tarefas

- [x] T1: fragmentos em `Charges` e uso em lembrete, aviso de cobrança e SMS; criar `MinorRecipientIT` (CA1, CA2, CA4 pelo lembrete) — cobre CA1, CA2, CA4, CA6 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=MinorRecipientIT,ReminderJobIT,ChargeNoticeIT,BlockWarningIT,ChargeReminderSendIT" -Djacoco.skip=true`
- [x] T2: recibo e pagamento recusado; casos novos em `ReceiptEmailIT` (menor sem pagador e responsável trocado) e `PaymentConfirmationsIT` (recusa) — cobre CA3, CA4, CA6 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=ReceiptEmailIT,PaymentConfirmationsIT" -Djacoco.skip=true`
- [x] T3: pagador exibido na gaveta e em Em atraso; casos novos em `ChargePanelIT` e `OverdueChargesIT` — cobre CA5, CA6 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=ChargePanelIT,OverdueChargesIT" -Djacoco.skip=true`

## 6. Decisões

- D1 (muda o comportamento): no menor vale o responsável financeiro de hoje, mesmo que a cobrança guarde outro. Motivo: RN-RSP-02 ("só ele recebe cobranças e lembretes") e é o que `PayerEmail` já faz (RN-ALU-09); corrige junto o envio ao responsável antigo. Alternativa: só trocar o retorno ao aluno quando o gravado é nulo, mantendo o antigo.
- D2 (muda o comportamento): o pagador exibido segue a mesma regra do envio. Motivo: a janela de pagamento diz para qual e-mail o recibo vai. Alternativa: mudar só o envio, com a tela mostrando o aluno.
- D3: resolver na leitura, num fragmento SQL, sem corrigir `payer_guardian_id` nem criar migração. Motivo: cobre as cobranças já gravadas e todos os caminhos de criação. Alternativa: atualizar as cobranças abertas na edição do nascimento e na troca do financeiro.
- D4: não há teste para "responsável sem conta": o esquema já o impede e o problema real é o pagador nulo, coberto pelo CA1 e CA2.

## Construção

- T1 — arquivos: `billing/Charges.java` (`minor`, `payerGuardian`, `payerEmail`, `payerPhone`), `billing/ReminderSender.java`, `billing/ChargeNoticeJob.java`, `billing/BlockWarningSms.java`, `billing/MinorRecipientIT.java` (novo) — prova: comando da T1 (junto com T2 e T3, abaixo) → MinorRecipientIT 3, ReminderJobIT 10, ChargeNoticeIT 9, BlockWarningIT 6, ChargeReminderSendIT 5, sem falha
- T2 — arquivos: `payment/Payments.java`, `payment/PaymentConfirmations.java`, `ReceiptEmailIT.java`, `PaymentConfirmationsIT.java` — prova: ReceiptEmailIT 5 e PaymentConfirmationsIT 18, sem falha
- T3 — arquivos: `billing/ChargeActions.java`, `billing/OverdueCharges.java`, `ChargePanelIT.java`, `OverdueChargesIT.java` — prova: ChargePanelIT 5 e OverdueChargesIT 9, sem falha

Testes do item: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=MinorRecipientIT,ReminderJobIT,ChargeNoticeIT,BlockWarningIT,ChargeReminderSendIT,ReceiptEmailIT,PaymentConfirmationsIT,ChargePanelIT,OverdueChargesIT" -Djacoco.skip=true` → 70 testes, 0 falhas, BUILD SUCCESS. Nenhuma asserção antiga mudou.
Desvios: além de `minor` e `payerGuardian`, `Charges` ganhou `payerEmail` e `payerPhone`, para as cinco consultas não repetirem o mesmo `case`. Front não foi tocado (sem `lint` e `typecheck`). `search/GlobalSearch.java` ainda usa o pagador gravado só para achar a cobrança por CPF, e-mail ou telefone na busca; não envia nem exibe pagador, ficou de fora.

## Verificação

### Rodada 1 — OK — 25/12/2026, estado b124ac2846ca143e04d44796280d8fb9d684ae3c

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `MinorRecipientIT.toGuardian`: aviso, lembrete, bloqueio (e-mail e SMS) e manual vão só ao responsável |
| CA2 | PASSOU | `MinorRecipientIT.nobody`: nada ao aluno, `SKIPPED` com `NO_ADDRESS` e `NO_PHONE` |
| CA3 | PASSOU | `ReceiptEmailIT.minorReceiptGoesToCurrentGuardian` e `PaymentConfirmationsIT.refusedMailOfMinorGoesToGuardian` (ator sem conta); recibo online lido no código: conta iniciadora, senão `done.email()` |
| CA4 | PASSOU | `MinorRecipientIT.currentGuardian` (lembrete) e `ReceiptEmailIT` (recibo) |
| CA5 | PASSOU | `ChargePanelIT.minorPayerIsGuardian` e `OverdueChargesIT.minorPayerIsGuardian` |
| CA6 | PASSOU | ITs existentes verdes; o diff dos testes só acrescenta casos |

Comandos:
- `./backend/mvnw -f backend/pom.xml test` → saída 0 (inclui os testes de contrato)
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=<9 ITs do item>" -Djacoco.skip=true` → 70 testes, 0 falhas, BUILD SUCCESS
- Front-end não tocado e nenhuma tela muda no código (só o valor de `payer`): sem lint, e2e nem visual locais

Achados:
- nenhum obrigatório
- sugestão, código, `ChargeActions.read` e `OverdueCharges.list` — menor sem responsável nenhum ainda aparece como pagador (`STUDENT`, sem e-mail nem telefone), embora nada seja enviado a ele

## Entrega

- Muda: o lembrete de cobrança, o aviso e o bloqueio por atraso, e o recibo de pagamento de menor passam a ir só ao responsável financeiro. Sem responsável com e-mail ou telefone, nada é enviado ao aluno e o histórico registra `SKIPPED` (`NO_ADDRESS` ou `NO_PHONE`).
- Cobrança de menor usa o responsável atual como pagador (`minor`, `payerGuardian`, `payerEmail`, `payerPhone` em `Charges`), nas consultas de cobrança e de atraso.
- Verificado: rodada 1 OK no estado `b124ac28`; `ReceiptEmailIT`, `PaymentConfirmationsIT`, `ChargePanelIT`, `OverdueChargesIT` e `MinorRecipientIT` verdes, e `mvnw test` com saída 0.
- Decisões: o caso sem responsável nenhum continua aparecendo como pagador `STUDENT` nas listagens (sugestão da verificação, fora deste item). `search/GlobalSearch.java` ficou de fora (só usa o pagador gravado para achar a cobrança).
- Limitações: nenhuma regressão local nova nesta entrega (a base `dev` não avançou desde a verificação); o CI do PR é a prova do conjunto. Não há `specs/backlog.md` no repositório (o backlog são as issues), então o passo de marcar `feito` no backlog não se aplica.
