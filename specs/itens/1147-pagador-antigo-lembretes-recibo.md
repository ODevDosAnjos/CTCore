# 1147 — Técnica: pagador antigo nos lembretes de adulto e no recibo de menor sem pagador gravado

Origem: issue #1147. Branch: `item/1147-pagador-antigo-lembretes-recibo`.
Tempos: especificar 6 (2) · construir 11 (2) · verificar 10 (2 rodadas; regressão 6) · entregar 1

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Corrigir os dois restos da #1057: responsável desligado que continua recebendo as cobranças antigas de aluno adulto (RN-RSP-02, RN-RSP-05) e recibo de menor sem pagador gravado que sai em nome do próprio aluno (RN-COB-16, RN-COB-18).

Fora do escopo: recibos de cobranças pagas antes deste item (D3); quem recebe quando quem paga online não é o financeiro; a busca geral por CPF, e-mail ou telefone do responsável gravado; cobranças novas (já nascem certas).

## 2. Requisitos

- R1: em cobrança de aluno adulto, o responsável gravado só é o pagador (lembretes, aviso, bloqueio por e-mail e SMS, e-mail de recibo e de recusa, gaveta e Em atraso) enquanto for o responsável financeiro do aluno; desligado ou trocado, é o próprio aluno (D1).
- R2: o recibo (PDF e página pública) de cobrança de menor paga sem pagador gravado, ou com outro responsável gravado, traz o responsável financeiro da data da baixa, não o aluno (D2); sem responsável financeiro na baixa, vale o nome do aluno (D4).
- R3: o nome no recibo não muda depois da baixa, ainda que o responsável seja trocado ou desligado (D2).
- R4: menor sem baixa e adulto com o responsável financeiro gravado continuam como hoje.
- R5: a especificação registra as regras de R1 a R3 (RN-COB-16 e RN-COB-18).

## 3. Critérios de aceite

- CA1 (R1): dado um adulto com cobrança aberta que guarda um responsável já desligado, quando sai o lembrete, então vai ao e-mail do aluno e nada vai ao responsável; a gaveta mostra o aluno como pagador (`STUDENT`).
- CA2 (R1): dado um adulto cuja cobrança guarda o responsável A, ainda ligado mas não mais financeiro, quando sai o lembrete, então vai ao aluno e não a A nem ao financeiro atual.
- CA3 (R2): dado um menor com cobrança sem pagador gravado, quando ela é paga, então o PDF traz "Pago por" o responsável financeiro, com o CPF dele.
- CA4 (R2, R3): dado um menor cuja cobrança guarda A e o financeiro na baixa é B, quando ela é paga e depois o financeiro muda de novo, então o PDF continua com B.
- CA5 (R1, R2): dado um adulto com cobrança que guarda um responsável desligado, quando ela é paga, então o PDF traz o aluno.
- CA6 (R4): os testes existentes de lembrete, aviso, gaveta, atraso e recibo seguem verdes sem mudar asserção.
- CA7 (R5): RN-COB-16 e RN-COB-18 em `docs/especificacao/10-cobrancas.md` descrevem o comportamento.
- CA8 (R2, R3): dado um menor sem responsável financeiro na baixa (cadastro rápido, com responsável provisório), quando a cobrança é paga, então o PDF traz "Pago por" o aluno, e o nome continua o mesmo depois de cadastrado o responsável.

## 4. Plano técnico

- Dados: sem migração. A baixa passa a gravar `charge.payer_guardian_id`; as funções `receipt_pdf_data` e `public_receipt` já leem essa coluna.
- API: rotas, esquema, OpenAPI e MSW não mudam; muda só o valor de `payer` na gaveta e em Em atraso.
- Interface: nenhum arquivo do front. Telas que este item pode mudar (só o dado): gaveta da cobrança, janela "Registrar pagamento", Financeiro › Em atraso e o recibo. Nenhuma referência visual muda.
- Segurança: dado pessoal de responsável desligado deixa de ser usado. A subconsulta filtra `organization_id`, além do RLS. Sem rota, permissão ou ação de auditoria novas (a baixa já grava `payment.registered`).
- Arquivos a alterar:
  - `backend/src/main/java/br/com/ctcore/billing/Charges.java`, `payerGuardian`: uma só subconsulta em `student_guardian` com `financial` e, no adulto, `guardian_id = charge.payer_guardian_id`. Todos os envios e listagens já passam por ela (`ReminderSender`, `ChargeNoticeJob`, `BlockWarningSms`, `ChargeActions.read`, `OverdueCharges`, `Payments`, `PaymentConfirmations`), sem mudança neles.
  - `backend/src/main/java/br/com/ctcore/payment/Payments.java`, `recordConfirmed` (caminho único de balcão, comprovante e online): o `update charge set status = 'PAID'` grava também `payer_guardian_id` com `Charges.payerGuardian`, passando `:now` do `Clock`.
  - `docs/especificacao/10-cobrancas.md`: RN-COB-16 e RN-COB-18.
  - Testes: `billing/ReminderJobIT.java`, `billing/ChargePanelIT.java`, `payment/PaymentReceiptIT.java`.
- Riscos: teste que grava na cobrança um responsável não ligado e paga pelo serviço passaria a ver o aluno (os atuais ligam o responsável como financeiro; `PublicReceiptIT` insere o pagamento direto).

## 5. Tarefas

- [x] T1: atualizar RN-COB-16 e RN-COB-18 (regra antes do código) — cobre CA7 — prova: leitura do diff.
- [x] T2: `Charges.payerGuardian` e casos do adulto em `ReminderJobIT` e `ChargePanelIT` — cobre CA1, CA2, CA6 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=ReminderJobIT,ChargePanelIT,MinorRecipientIT,ChargeNoticeIT,BlockWarningIT,OverdueChargesIT" -Djacoco.skip=true`
- [x] T3: gravar o pagador na baixa em `Payments.recordConfirmed` e casos em `PaymentReceiptIT` — cobre CA3, CA4, CA5, CA6 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=PaymentReceiptIT,PublicReceiptIT,ReceiptEmailIT,PaymentConfirmationsIT,PaymentProofsIT" -Djacoco.skip=true`
- [x] T4: na RN-COB-16, trocar "no menor, o responsável financeiro, nunca o aluno" por "no menor, o responsável financeiro (sem responsável financeiro cadastrado na baixa, o recibo sai em nome do aluno; o responsável provisório do cadastro rápido não aparece)"; acrescentar o caso em `PaymentReceiptIT`, sem mudar código de produção (D4) — cobre CA7, CA8 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=PaymentReceiptIT" -Djacoco.skip=true`

## 6. Decisões

- D1 (muda o comportamento, do agente): no adulto, o responsável gravado vale só enquanto for o financeiro; senão, o aluno. Motivo: RN-RSP-02 (só o financeiro recebe) e as cobranças novas de adulto já nascem sem pagador, ou seja, do aluno. Alternativas: manter o gravado enquanto estiver ligado, mesmo sem ser o financeiro; ou passar ao financeiro de hoje.
- D2 (muda o comportamento, do agente): a baixa grava o pagador da mesma regra do envio. Motivo: recibo e e-mail do recibo ficam com a mesma pessoa e o nome não muda depois. Alternativa: resolver na leitura, nas duas funções do banco (migração), com o nome mudando quando o responsável muda.
- D3 (suposição, do agente): sem correção das cobranças já pagas, porque ainda não há produção nem dado real. Se estiver errada, falta uma migração que grave o pagador nas pagas de menor.
- D4 (muda o comportamento, do agente; ajuste pedido no achado 1 da verificação, rodada 1): menor sem responsável financeiro na baixa (RN-ALU-09, só pagamento no balcão) continua com o recibo em nome do aluno, como hoje. Motivo: o recibo exige um nome (RN-COB-16) e não há pagador identificado; o responsável provisório é só nome e telefone, sem CPF, e sai da ficha quando o primeiro responsável é cadastrado, então usá-lo exigiria coluna e migração para congelar o nome. A issue admite registrar por que o comportamento atual vale. Alternativas: mostrar o responsável provisório; ou um texto como "Responsável não cadastrado".

## Construção

- T1: `docs/especificacao/10-cobrancas.md` (RN-COB-16, RN-COB-18). Prova: leitura do diff.
- T2: `billing/Charges.java` (`payerGuardian`), `ReminderJobIT` e `ChargePanelIT`. Prova: `mvnw verify` só com os ITs, em uma execução junto com a T3: ReminderJobIT 11, ChargePanelIT 6, MinorRecipientIT 3, ChargeNoticeIT 9, BlockWarningIT 6, OverdueChargesIT 9, sem falha.
- T3: `payment/Payments.java` (`recordConfirmed`) e `PaymentReceiptIT`. Prova: PaymentReceiptIT 9, PublicReceiptIT 3, ReceiptEmailIT 5, PaymentConfirmationsIT 18, PaymentProofsIT 12, sem falha.
- Sem a correção (código de produção revertido por patch e reaplicado em seguida), os 5 testes novos falham: ChargePanelIT 1, ReminderJobIT 1, PaymentReceiptIT 3.
- Nada de front, OpenAPI, MSW ou migração: `lint` e `typecheck` do front não se aplicam. A regressão fica para a verificação e o CI. Desvios: nenhum.
- Observação: menor sem responsável financeiro na baixa (caso que o item não define) continua com o nome do aluno no recibo.

### Correção da rodada 1

- T4 (D4, achado 1; causa: especificação): frase da RN-COB-16 em `docs/especificacao/10-cobrancas.md` e caso `minorWithoutFinancialGuardian` em `PaymentReceiptIT`; nenhum código de produção mudou. Prova: `mvnw verify -Dit.test=PaymentReceiptIT` (comando da T4): 10 testes, sem falha. A observação acima passa a ter decisão (D4). Regressão: fica para a verificação e o CI.

## Verificação

### Rodada 1 — CORRIGIR_ESPEC — 7f38efe87b0b76740ff62b5af28462bc9b8cbc17

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `ReminderJobIT.adultFormerPayer` (vai ao aluno, nada ao responsável) e `ChargePanelIT.adultFormerPayerIsStudent` (`STUDENT`) |
| CA2 | PASSOU | `ReminderJobIT.adultFormerPayer`: com A ligado e outro financeiro, só o aluno recebe (nenhum e-mail `gen-%`) |
| CA3 | PASSOU | `PaymentReceiptIT.minorWithoutStoredPayer` |
| CA4 | PASSOU | `PaymentReceiptIT.minorPayerFrozenAtPayment` |
| CA5 | PASSOU | `PaymentReceiptIT.adultFormerPayer` |
| CA6 | PASSOU | 91 testes de integração sem falha; o diff dos testes só acrescenta casos |
| CA7 | PASSOU | diff de `10-cobrancas.md` (RN-COB-16, RN-COB-18); ver o achado 1 sobre o texto da RN-COB-16 |

Comandos:

- `./backend/mvnw -f backend/pom.xml test` → 268 testes, 0 falhas.
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=ReminderJobIT,ChargePanelIT,PaymentReceiptIT,MinorRecipientIT,ChargeNoticeIT,BlockWarningIT,OverdueChargesIT,PublicReceiptIT,ReceiptEmailIT,PaymentConfirmationsIT,PaymentProofsIT" -Djacoco.skip=true` → 91 testes, 0 falhas.
- Front, OpenAPI, MSW e migração não mudaram: nada de front nem visual a rodar.

Achados obrigatórios:

1. **Especificação** (causa: especificação). Local: R2, seção 6 e a frase nova da RN-COB-16 em `docs/especificacao/10-cobrancas.md`. Esperado: o recibo de menor "nunca" traz o aluno, ou a regra diz o que vale quando não há responsável financeiro. Observado: menor sem responsável financeiro é caso previsto (RN-ALU-09: "só pagamento manual no balcão"; `StudentQuickRegistration.apply` grava só o responsável provisório e gera a primeira cobrança sem `student_guardian`). Nele `payerGuardian` dá nulo e o recibo (`coalesce(g.name, s.name)`, V118 e V85) sai "Pago por" com o nome e o CPF (se houver) do próprio menor, que é o defeito descrito na issue. A "Construção" trata como caso não definido, sem decisão registrada nem teste. Evidência: leitura do código citado (não há teste do caso). Corrigir: registrar em "Decisões" o que o recibo mostra nesse caso (manter o atual com o motivo, ou outro nome, como o do responsável provisório), ajustar R2 e a RN-COB-16 para não afirmar o contrário, e cobrir o caso com um teste em `PaymentReceiptIT`.

Sugestões: nenhuma.

Resultado: `CORRIGIR_ESPEC`.

### Rodada 2 — OK — 102131af57ef43c4ad211bf8a7f66fa2f1e0bf4d

Lido só o que mudou desde a rodada 1 (`git diff 7f38efe8 102131af`): RN-COB-16, um caso em `PaymentReceiptIT` e o arquivo do item (R2, CA8, T4, D4). Nenhum código de produção mudou.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA5 | PASSOU | mantidos da rodada 1; os testes rodaram de novo sem falha |
| CA6 | PASSOU | 92 testes de integração e 268 rápidos, sem falha; o diff dos testes só acrescenta casos |
| CA7 | PASSOU | RN-COB-16 passa a dizer o que vale sem responsável financeiro na baixa; coerente com a RN-COB-18, R2 e D4 |
| CA8 | PASSOU | `PaymentReceiptIT.minorWithoutFinancialGuardian` (PDF com o aluno antes e depois de cadastrado o responsável) |

Achado 1 da rodada 1: resolvido (decisão D4 registrada no arquivo e na issue, R2 e RN-COB-16 ajustados, caso com teste).

Comandos:

- `./backend/mvnw -f backend/pom.xml test` → 268 testes, 0 falhas.
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=ReminderJobIT,ChargePanelIT,PaymentReceiptIT,MinorRecipientIT,ChargeNoticeIT,BlockWarningIT,OverdueChargesIT,PublicReceiptIT,ReceiptEmailIT,PaymentConfirmationsIT,PaymentProofsIT" -Djacoco.skip=true` → 92 testes, 0 falhas.
- Front, OpenAPI, MSW e migração não mudaram: nada de front nem visual a rodar.

Achados obrigatórios: nenhum. Sugestões: nenhuma.

Resultado: `OK`.

## Entrega

- O que muda: em cobrança de aluno adulto, o responsável gravado só é o pagador enquanto for o financeiro; senão, o próprio aluno. A baixa grava o pagador na cobrança, e o recibo de menor sem pagador gravado (ou com outro) traz o responsável financeiro da data da baixa, sem mudar depois. RN-COB-16 e RN-COB-18 atualizadas. Sem migração, sem mudança de API ou de front.
- Verificação: rodada 2 `OK`; 268 testes rápidos e 92 de integração do item, sem falha. A regressão completa é do CI.
- Decisões: D1, D2 e D4 (na issue, `decidido pelo agente`); D3, sem correção das cobranças já pagas (sem produção nem dado real).
- Limitação: menor sem responsável financeiro na baixa segue com o recibo em nome do aluno (D4).
