# 104 — RF-PAG-08 · Estorno total ou parcial

Origem: issue #104 (Sprint 11 · Pagamentos online), `docs/especificacao/11-pagamentos-mercado-pago.md` (RF-PAG-08, RN-PAG-14, RN-PAG-15, RN-PAG-16), `10-cobrancas.md` (RF-COB-02, RN-COB-16, situação "Estornada"), `02-contas-e-acesso.md` (linha "Estorno, renegociação, cancelar cobrança"), `00-visao-geral.md` (RNF-47, RNF-57, RNF-40) e o canvas `Estornar.dc.html` e `Recibo.dc.html` (só histórico). Branch: `item/104-estorno-total-ou-parcial`.

Tempos: especificar 5 · construir 64 (3 rodadas) · verificar 62 (regressão 56; 3 rodadas) · entregar 3 (2 rodadas)

Item feito em três etapas no mesmo branch e no mesmo PR; cada etapa termina com `lint`, `typecheck` e os testes das suas tarefas verdes, com um commit.

| Etapa | Entrega | Tarefas |
| --- | --- | --- |
| 1 | Back-end do estorno: dados, porta e simulador, rota de estorno, recibo cancelado e recibo com sufixo | T1 a T4 |
| 2 | Back-end da contestação: aviso do provedor, alerta, notificação e volta da cobrança a "Em aberto" | T5 |
| 3 | Front-end: contrato no MSW, janela "Estornar", painel, recibo público, notificação, e2e e visual | T6 a T9 |

## 1. Objetivo

Coordenador e Administrador da unidade estornam, no painel da cobrança paga, o pagamento inteiro ou parte dele, com motivo (RF-PAG-08). Pagamento online é devolvido pelo provedor de pagamento (simulador até a Sprint 23, RN-PAG-14); Pix na chave, dinheiro, maquininha e transferência são devolvidos por fora e o sistema só registra (RN-PAG-15). No total, a cobrança fica "Estornada" e o recibo é cancelado; no parcial, a cobrança continua "Paga", o recibo é cancelado e nasce outro com o valor líquido, o mesmo número com sufixo (0153-A) e a observação do estorno. A contestação no cartão chega pelo aviso do provedor e vira alerta; se o banco der razão ao aluno, a cobrança volta a "Em aberto" (RN-PAG-16).

Fora do escopo: estornar ou usar como crédito o "Pagamento em duplicidade" (RN-COB-15, fica com o "Precisa de atenção"); descontar estornos nos totais de Recebimentos do dia, da lista de cobranças e dos relatórios (D13); e-mail de estorno (D7); boleto (#101) e débito automático (#103); tela do simulador; conexão real (Sprint 23); chave de recurso e nota de versão (D12).

Telas que este item pode mudar: Financeiro › Cobranças › painel da cobrança (botão "Estornar" na cobrança paga, linha do estorno em "Origem e histórico", recibo com sufixo e marca de cancelado em "Pagamentos e recibos") e a janela nova "Estornar" (caso visual novo `cobranca-estornar`); a página pública do recibo (`/recibo/{codigo}`: sufixo e "Recibo cancelado", sem caso visual, D6); o painel do sino (tipo novo de notificação, sem caso visual novo). O PDF do recibo muda de conteúdo, sem caso visual. Os casos `cobranca-painel`, `cobranca-cancelar`, `cobranca-registrar`, `cobranca-renegociar`, `cobrancas*`, o Financeiro do portal e o Início não mudam.

## 2. Requisitos

- R1 (RF-PAG-08, RF-COB-02): o painel da cobrança libera "Estornar" (`actions.refund` verdadeiro) só na cobrança com situação gravada `PAID` para quem tem cobranças completo na unidade dela; nas demais situações a ação não aparece (RNF-57).
- R2 (RF-PAG-08, D11): `POST /api/v1/charges/{id}/refund` recebe `key` (uuid), `kind` (`TOTAL` ou `PARTIAL`), `amountCents`, `reason` e `reasonText`; no total, `amountCents` é o líquido do pagamento; no parcial, de 1 centavo até o líquido menos 1 centavo.
- R3 (RN-PAG-14, RN-PAG-15, RNF-47, D1): motivo obrigatório da lista "estornar" (`REFUND`: STUDENT_REQUEST, DUPLICATE_PAYMENT, WRONG_VALUE, AGREEMENT, SERVICE_NOT_PROVIDED) mais "Outro" com texto de 3 a 200.
- R4 (RN-PAG-14, D1): pagamento online (com identificador do provedor) é estornado no provedor, pelo valor pedido, antes de gravar; pagamento de outro meio só é registrado.
- R5 (RN-PAG-14, RN-PAG-15): estorno total: pagamento `REFUNDED`, recibo vigente cancelado, cobrança `REFUNDED` ("Estornada"), sem recibo novo.
- R6 (RN-PAG-14, D2, D6): estorno parcial: pagamento e cobrança continuam pagos, o recibo vigente é cancelado e nasce um recibo com o mesmo número, o próximo sufixo (A, B, …), o valor líquido e a observação "Estorno parcial de R$ X em dd/mm/aaaa".
- R7 (RN-PAG-14, RN-AUD-02): todo estorno grava `payment.refunded` na auditoria, com valor, tipo, meio, recibo cancelado, recibo novo e o motivo; sem dado de cartão.
- R8 (D4): o mesmo `key` repetido para a mesma cobrança devolve o painel sem novo estorno; dois pedidos simultâneos não estornam além do líquido.
- R9 (D6): recibo cancelado continua abrindo pelo código: o PDF e a página pública dizem "Recibo cancelado"; o recibo com sufixo mostra o número com sufixo, o valor líquido e a observação.
- R10 (RF-COB-02): o painel mostra em "Origem e histórico" cada estorno (valor, total ou parcial, data, quem fez e motivo) e, em "Pagamentos e recibos", o recibo vigente com sufixo e a marca de cancelado.
- R11 (RN-PAG-16, D8): contestação vinda do aviso do provedor abre o alerta `DISPUTE` da tentativa e notifica `PAYMENT_DISPUTED` aos Administradores da unidade e aos Coordenadores; a cobrança continua paga.
- R12 (RN-PAG-16, D8): se o banco der razão ao aluno (`CHARGED_BACK`), cada pagamento da tentativa vira `REFUNDED`, o recibo vigente é cancelado, a cobrança volta a `OPEN` (Pendente, Vence hoje ou Em atraso pela data) e a auditoria grava `payment.charged_back`; se der razão à academia, o alerta é resolvido e nada mais muda.
- R13 (RNF-40, D9): o simulador estorna parte do valor com chave de idempotência e resolve a contestação a favor de um lado ou do outro.
- R14 (AGENTS.md): textos da janela, do painel, da página pública e da notificação em pt-BR nos arquivos de tradução; a janela funciona a partir de 360 px e passa no axe nos dois temas.

## 3. Critérios de aceite

- CA1 (R1): dado uma cobrança paga e o Administrador da unidade, quando abre o painel, então `actions.refund` é verdadeiro e o botão "Estornar" aparece; em cobrança em aberto, cancelada, renegociada, em conferência ou estornada, `actions.refund` é falso e o botão não aparece.
- CA2 (R2, R5, R7): dado uma cobrança paga no balcão (dinheiro, R$ 150,00, recibo 0153), quando o Administrador estorna `TOTAL` com 15000 e motivo `STUDENT_REQUEST`, então a resposta é 200 com a cobrança `REFUNDED`, o pagamento `REFUNDED`, o recibo 0153 cancelado, nenhum recibo novo, o provedor não é chamado e a auditoria tem `payment.refunded` com o motivo.
- CA3 (R2, R4, R6, R7): dado uma cobrança paga por Pix online (R$ 150,00, recibo 0153), quando estorna `PARTIAL` de 5000, então o simulador registra 5000 estornados com a chave do pedido, a cobrança e o pagamento continuam pagos, o recibo 0153 fica cancelado e nasce o 0153-A de R$ 100,00 com a observação "Estorno parcial de R$ 50,00 em <data local>"; um segundo parcial de 2000 cancela o 0153-A e cria o 0153-B de R$ 80,00; um `TOTAL` de 8000 depois cancela o 0153-B e deixa a cobrança `REFUNDED`.
- CA4 (R2): dado o pedido `PARTIAL` com 0, negativo, igual ou maior que o líquido, ou `kind` fora da lista, ou `key` ausente, então 400 com o campo (`amountCents`, `kind` ou `key`) e nada muda; `TOTAL` com `amountCents` diferente do líquido dá 409 e nada muda.
- CA5 (R3): dado motivo ausente, fora da lista `REFUND`, ou `OTHER` sem texto (ou com menos de 3 ou mais de 200), então 400 em `reason` ou `reasonText` e nada muda.
- CA6 (R1, R2): dado cobrança em aberto, cancelada, renegociada, em conferência ou já estornada, quando pede o estorno, então 409 e nada muda.
- CA7 (R4): dado pagamento online e o provedor desligado ou falhando, quando pede o estorno, então 503 `PAYMENT_UNAVAILABLE` e nada é gravado.
- CA8 (R8): dado um estorno parcial já feito com a chave K, quando o mesmo pedido chega de novo com K, então 200 com o mesmo painel, sem segundo estorno no simulador nem segunda linha de auditoria; K usado em outra cobrança dá 409; dois parciais simultâneos que somados passam do líquido resultam em um só gravado e o outro em 400 ou 409.
- CA9 (R1, R2): Professor, Aluno ou Responsável recebem 403; Administrador de outra unidade e qualquer pessoa de outra organização recebem 404 (isolamento entre organizações e entre perfis); sem sessão, 401.
- CA10 (R9): dado o recibo 0153 cancelado, quando abre `/recibo/{codigo}` ou o PDF por código, então aparece "Recibo cancelado"; o 0153-A mostra "0153-A", R$ 100,00 e a observação; o e-mail e o portal leem o mesmo valor líquido.
- CA11 (R9, R10): dado um estorno parcial, o Financeiro do portal, a ligação do portal e Recebimentos do dia mostram uma linha só por pagamento, com o recibo vigente (0153-A), sem repetir o pagamento.
- CA12 (R10): dado o painel depois de um parcial e de um total, então "Origem e histórico" lista os dois estornos com valor, tipo, data, quem fez e motivo, e "Pagamentos e recibos" mostra o recibo vigente com sufixo e, no total, a marca de cancelado.
- CA13 (R11): dado um pagamento online aprovado, quando o simulador contesta e o aviso chega, então a tentativa fica `DISPUTED`, há um alerta `DISPUTE` em aberto, a notificação `PAYMENT_DISPUTED` chega aos Administradores da unidade e aos Coordenadores, a cobrança continua `PAID`; o aviso repetido não cria segundo alerta nem segunda notificação.
- CA14 (R12): dado a tentativa contestada, quando o simulador dá razão ao aluno e o aviso chega, então cada pagamento da tentativa fica `REFUNDED`, o recibo vigente é cancelado, a cobrança fica `OPEN` com situação `OVERDUE` se o vencimento mais a tolerância já passou (senão `PENDING` ou `DUE_TODAY`), a auditoria tem `payment.charged_back` com ator sistema e o alerta é resolvido; quando dá razão à academia, a tentativa volta a `APPROVED`, o alerta é resolvido e a cobrança, o pagamento e o recibo não mudam.
- CA15 (R13): no simulador, `refund(id, valor, chave)` soma o estornado e só vira `REFUNDED` quando chega ao valor total; a mesma chave não estorna de novo; valor acima do restante lança `IllegalArgumentException`; `resolveDispute` só sai de `DISPUTED`, para `CHARGED_BACK` ou `APPROVED`.
- CA16 (R14, R1, R2, R3): na janela "Estornar", o resumo traz aluno, referência, data, meio, valor e recibo; "Total" mostra o valor a devolver e "Parcial" pede o valor; o aviso diz se a devolução é pelo pagamento online ou por fora; o botão "Estornar R$ X" só habilita com valor válido e motivo; erro 400 aparece no campo, 409 e 404 no alto; ao terminar, aviso de sucesso e o painel recarrega.
- CA17 (R14): a janela abre dentro da moldura a partir de 360 px sem rolagem lateral, passa no axe nos dois temas e o caso visual `cobranca-estornar` tem referência commitada; textos só no `pt-BR.json`.

## 4. Plano técnico

- Dados (migração `V85__payment_refund.sql`, a criar; reverter descrito no cabeçalho, como a V81):
  - `payment_refund` (id uuid pk = `key` do pedido; `organization_id`, `payment_id`, `charge_id`, `unit_id`, `amount_cents > 0`, `kind` `TOTAL`/`PARTIAL`, `origin` `MANAGEMENT`/`CHARGEBACK`, `reason_code`, `reason` (texto do Outro), `refunded_by_account_id` nulo no chargeback, `refunded_at`, `canceled_receipt_id` not null **unique**, `new_receipt_id` nulo, chaves compostas com `organization_id` como na V39), RLS `organization_scope` forçada e sem DELETE nem UPDATE para o papel operacional (mesma técnica da V81). O recibo cancelado é derivado: existe `payment_refund.canceled_receipt_id = receipt.id` (D3), sem UPDATE em `receipt`.
  - `receipt`: `suffix text not null default ''` (check `^[A-Z]?$`), `amount_cents bigint` nulo (nulo = valor do pagamento), `note text` nulo; troca `unique (payment_id)` por nada e `unique (unit_id, number)` por `unique (unit_id, number, suffix)`.
  - `payment`: devolve só `update (status)` ao papel operacional (concessão por coluna, laço de grantees como na V45), para o total e o chargeback marcarem `REFUNDED` e liberarem `payment_one_confirmed`.
  - visão `payment_latest_receipt` com `security_invoker = true`: o recibo de maior sufixo de cada pagamento e `canceled` (booleano derivado).
  - `public_receipt` e `receipt_pdf_data` recriadas (drop e create, o retorno muda): número, `suffix`, valor `coalesce(r.amount_cents, p.amount_cents)`, `note`, `canceled` e a data do cancelamento.
  - `payment_attempt.status` aceita `CHARGED_BACK`; `payment_alert.kind` aceita `DISPUTE`; `notification_type_check` ganha `PAYMENT_DISPUTED` (lista da V81 mais o novo).
  - Seed `infra/seed/30-estornos.sql` (a criar): um estorno parcial de um pagamento já semeado (o de `18-cobrancas.sql`), com o recibo `-A`, ids por `md5`, `on conflict do nothing`.
- API:
  - `POST /api/v1/charges/{id}/refund` (novo, `ChargeController`): corpo `ChargeRefundInput` {`key` uuid, `kind`, `amountCents`, `reason`, `reasonText`}; 200 com `ChargeDetail`; 400 (campo), 401, 403 (sem cobranças), 404 (outra organização ou unidade fora do alcance), 409 (situação, `amountCents` do total diferente do líquido, `key` de outra cobrança), 503 `PAYMENT_UNAVAILABLE`. Cobranças completo na unidade da cobrança (como cancelar). Grava `payment.refunded`.
  - `ChargeDetail` (`GET /charges/{id}`): `actions.refund` liberado (R1); `payments[].refundedCents`; `payments[].receipt` ganha `suffix` e `canceled` (é o recibo vigente, ou o último cancelado no total); `refunds[]` novo {`amountCents`, `kind`, `origin`, `reason`, `reasonText`, `refundedAt`, `refundedBy`}.
  - Recibo com `suffix` (e `canceled` onde a tela o mostra) em `PublicReceipt` (`GET /public/receipts/{code}`), no recibo do `PortalFinance`/ligação do portal e em `DailyReceipts`; mesmo nome em todos.
  - Aviso do provedor (`POST /webhooks/payments`) não muda de forma; muda o efeito (R11, R12).
  - `docs/openapi.yaml`: rota e esquemas novos, descrição do `ChargeDetail` sem "`refund` fica `false` até o item", recibo com sufixo; `NotificationType` com `PAYMENT_DISPUTED`.
- Interface (a partir dos componentes base e da janela de ação da #461: `Modal`, `SummaryBox`, `ChoiceCards`, `MoneyField`, `ReasonSelect`, `Banner`; nenhuma classe solta de cor ou espaçamento):
  - `RefundDialog` (a criar, em `features/charges/`): resumo do pagamento, `ChoiceCards` Total/Parcial, `MoneyField` no parcial, aviso por meio (online: devolvido pelo pagamento online; outro: "devolvido por você, fora do sistema; o sistema só registra"), `ReasonSelect context="REFUND"`, resumo do efeito (total: cobrança Estornada e recibo cancelado; parcial: recibo 0153 cancelado e recibo 0153-A de R$ Y), botão `dangerSolid` "Estornar R$ X"; `key` gerada ao abrir (`crypto.randomUUID`) e reaproveitada nas tentativas; erros pelo `failureOf` do `CancelChargeDialog`. Abaixo de 640 px, a janela segue o `Modal` (página cheia), como as outras.
  - `ChargePanel`: "Estornar" em `SecondaryActions` quando `actions.refund` (abre `RefundDialog`, `onChanged` recarrega); `Open` ganha `"refund"`; linhas de estorno em "Origem e histórico"; link do recibo com sufixo (`0153-A`) e marca "Cancelado".
  - `PublicReceiptPage`: número com sufixo e faixa "Recibo cancelado" quando `canceled`.
  - Sino: `PAYMENT_DISPUTED` em `notificationActions.ts` (link Cobranças, ícone de alerta, tom `warn`), `useNotifications.ts` e `pt-BR.json`.
  - Quatro estados: a janela não carrega dados próprios (usa o painel, que já tem carregando, vazio, erro e sem permissão); o botão não existe para quem não pode.
- Segurança: permissão no servidor (cobranças completo na unidade, como `ChargeActions.requireFull`); 404 igual para outra organização e unidade fora do alcance; RLS nas tabelas novas; o recibo cancelado pelo link público não mostra mais do que hoje (CPF mascarado); o motivo não vai ao recibo (D6); nenhuma regra nem texto de código de domínio cita o fornecedor (`NoVendorNamesTest`); o valor vem do servidor (líquido calculado sob trava), o cliente só escolhe.
- Arquivos:
  - a alterar (vistos): `backend/src/main/java/br/com/ctcore/integration/PaymentGateway.java` (`refund(id, amountCents, idempotencyKey)`, `resolveDispute(id, payerWins)`), `integration/PaymentStatus.java` (`CHARGED_BACK`), `integration/simulated/SimulatedPaymentGateway.java`, `integration/IntegrationConfig.java` (porta desligada), `billing/ChargeActions.java` (`read`: refunds, recibo vigente pela visão, `actions.refund`; `Actions`, `PaymentView`, `Receipt`), `billing/ChargeController.java` (rota), `reason/Reasons.java` (`REFUND` e rótulos novos), `payment/PaymentConfirmations.java` (`FROM` com `DISPUTED`→`CHARGED_BACK`/`APPROVED`; `within`: `DISPUTED` abre `DISPUTE` e notifica, `CHARGED_BACK` chama o estorno de sistema, `APPROVED` vindo de `DISPUTED` só resolve o alerta), `payment/ReceiptPdf.java` (`Data` com sufixo, nota e cancelado), `payment/ReceiptFiles.java`, `payment/ReceiptMailer.java`, `payment/PublicReceiptController.java`, `payment/DailyReceipts.java`, `payment/PortalPayments.java` (joins de recibo pela visão), `student/PortalFinance.java` (idem), `notification/NotificationType.java` (`PAYMENT_DISPUTED`, `UNIT_MANAGERS`, não urgente), `docs/openapi.yaml`; `frontend/src/features/charges/ChargePanel.tsx`, `charges/types.ts`, `charges/useChargeActions.ts` (`refundCharge`), `features/reasons/reasons.ts`, `features/payments/PublicReceiptPage.tsx`, `features/charges/types.ts` (linha de Recebimentos), `features/portal/usePortalFinance.ts`, `features/notifications/notificationActions.ts`, `features/notifications/useNotifications.ts`, `src/i18n/pt-BR.json`, `src/mocks/handlers.ts` (`chargeDetail`, `MockReceipt` com sufixo e cancelado, rota de estorno, `MockCharge.status` com `REFUNDED`), `src/routes.test.ts` e `src/test/routePattern.test.ts` (lista de tipos), `visual/casos.ts`, `e2e/pagamento.spec.ts`.
  - a criar: `V85__payment_refund.sql`, `infra/seed/30-estornos.sql`, `payment/Refunds.java` (serviço: `refund` da gestão e `chargeBack` de sistema, mesmo miolo), `frontend/src/features/charges/RefundDialog.tsx` e `RefundDialog.test.tsx`; testes `billing/ChargeRefundIT.java`, `billing/ChargeRefundIsolationIT.java`, `payment/PaymentDisputeIT.java`.
- Reuso: `ChargeActions.requireCollections`/`requireFull` e `lock` (trava `for update`), `Reasons.validate`, `AuditEntry.coded`, `Payments.recordConfirmed` como modelo do recibo (contador não muda: o sufixo reaproveita o número), `PaymentConfirmations.alert`/`inOrganization`, `Notifications.publish` depois do commit, `PaymentAttempts` (chave do cliente como id), base de testes `ChargeActionsBase`, `PaymentOnlineBase` e `PortalPaymentBase` (relógio fixo e `truncate ... cascade`), `failureOf` e a janela de ação da #461 no front, `formatCurrency`/`formatDate`.
- Riscos:
  - recibo com mais de uma linha por pagamento duplica linhas em toda leitura que faz `join receipt on payment_id`: todas passam pela visão `payment_latest_receipt` (lista no item Arquivos); percebido pelo CA11 e pelos ITs existentes de recibo, portal e Recebimentos.
  - o provedor estornou e a gravação falhou: a mesma `key` repete o estorno sem dinheiro novo (a porta é idempotente pela chave) e grava; registrado como `ponytail:` no serviço, como a consulta dentro da transação da #96.
  - aviso do provedor depois do nosso estorno: o estado da tentativa já é gravado com o retorno da porta, então o aviso cai em `DUPLICATE`, sem alerta falso; coberto no `ChargeRefundIT`.
  - mudar a assinatura da porta quebra o adaptador desligado e os testes do simulador; `IntegrationWiringTest` e `SimulatedPaymentGatewayTest` pegam.
  - concessão de UPDATE por coluna depende do papel operacional existir na migração: `PaymentSchemaIT`/`SeedDataIT` e os ITs com o papel sem `BYPASSRLS` pegam.

## 5. Tarefas

- [x] T1: migração `V85__payment_refund.sql` (tabela, colunas e unicidades de `receipt`, concessão por coluna em `payment`, visão, funções recriadas, checks de tentativa, alerta e notificação), seed `30-estornos.sql` e casos de esquema no `PaymentSchemaIT` (RLS, sem DELETE/UPDATE em `payment_refund`, UPDATE só de `status` em `payment`, `canceled_receipt_id` único, sufixo único por número) — cobre CA10 (banco) e prepara CA2, CA3 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='PaymentSchemaIT,SeedDataIT' -Djacoco.skip=true`
- [x] T2: porta e simulador: `refund(id, amountCents, idempotencyKey)` parcial e idempotente, `resolveDispute(id, payerWins)`, `PaymentStatus.CHARGED_BACK`, porta desligada lançando `IllegalStateException` — cobre CA15 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='SimulatedPaymentGatewayTest,IntegrationWiringTest'`
- [x] T3: `Refunds.refund` (trava da cobrança, validação, líquido, provedor quando online, `payment_refund`, pagamento e cobrança, recibo com sufixo e nota no fuso da unidade, auditoria, `key` repetida), `Reasons.REFUND`, rota no `ChargeController`, `ChargeDetail` com `refunds`, `refundedCents`, recibo vigente e `actions.refund`, e o contrato no `openapi.yaml` — cobre CA1, CA2, CA3, CA4, CA5, CA6, CA7, CA8, CA9, CA12 (servidor) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='ChargeRefundIT,ChargeRefundIsolationIT,ChargePanelIT' -Djacoco.skip=true` e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest,ReasonsTest'`
- [x] T4: leituras do recibo pela visão (`PortalFinance`, `PortalPayments`, `DailyReceipts`, `ChargeActions`), `public_receipt`/`PublicReceiptController` com sufixo e cancelado, `ReceiptPdf` (número com sufixo, valor líquido, observação, "Recibo cancelado em dd/mm/aaaa") e `ReceiptMailer` com o valor líquido — cobre CA10, CA11 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest=ReceiptPdfTest` e `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='PublicReceiptIT,PaymentReceiptIT,DailyReceiptsIT,PortalFinanceIT,PortalPaymentsIT,ChargeRefundIT' -Djacoco.skip=true`
- [x] T5: contestação em `PaymentConfirmations` (`DISPUTED` abre alerta `DISPUTE` e notifica `PAYMENT_DISPUTED` depois do commit; `CHARGED_BACK` chama `Refunds.chargeBack` com ator sistema para cada cobrança da tentativa com pagamento confirmado; `APPROVED` vindo de `DISPUTED` resolve o alerta), `NotificationType.PAYMENT_DISPUTED` — cobre CA13, CA14 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='PaymentDisputeIT,PaymentConfirmationsIT,PaymentWebhookIT' -Djacoco.skip=true`
- [x] T6: front de dados: `types.ts` (detalhe, recibo, linha de Recebimentos), `refundCharge` em `useChargeActions.ts`, `REFUND` em `reasons.ts`, recibo com sufixo em `usePortalFinance.ts`, MSW (`chargeDetail` com `refunds`, `refundedCents`, recibo vigente e `actions.refund` na paga; `POST /charges/:id/refund` com as mesmas validações, 409 e `key` repetida; recibo público com sufixo e cancelado; Recebimentos e portal com o recibo vigente) — cobre CA1, CA4, CA8, CA11 (contrato no MSW) — prova: `cd frontend && npx vitest run src/mocks/charge-actions.msw.test.ts`
- [x] T7: `RefundDialog` e `ChargePanel` (botão, histórico, recibo com sufixo e cancelado) com textos no `pt-BR.json` — cobre CA12 (tela), CA16 — prova: `cd frontend && npx vitest run src/features/charges/RefundDialog.test.tsx src/features/charges/ChargePanel.test.tsx`
- [x] T8: `PublicReceiptPage` (sufixo e "Recibo cancelado") e notificação `PAYMENT_DISPUTED` no sino (`notificationActions.ts`, `useNotifications.ts`, `routes.test.ts`, `routePattern.test.ts`, `pt-BR.json`) — cobre CA10 (tela), CA13 (sino) — prova: `cd frontend && npx vitest run src/features/payments/PublicReceiptPage.test.tsx src/features/notifications/NotificationPanel.test.tsx src/routes.test.ts src/test/routePattern.test.ts src/i18n`
- [x] T9: e2e em `e2e/pagamento.spec.ts` (registrar no balcão, estornar parcial, conferir 0153-A no painel, estornar o resto e ver "Estornada", tudo dentro da moldura; janela a 360 px sem rolagem lateral e axe nos dois temas) e caso visual novo `cobranca-estornar` em `visual/casos.ts` (passos: abrir a cobrança do Bruno, registrar no balcão, abrir "Estornar", escolher "Parcial"), com a referência gerada só desse caso — cobre CA16, CA17 — prova: `cd frontend && npm run e2e -- e2e/pagamento.spec.ts` e `cd frontend && npm run test:visual:docker -- --update-snapshots -g "cobranca-estornar"`

## 6. Decisões

- D1 (muda o comportamento): a mesma janela serve a todo meio. Pagamento com identificador do provedor (`payment.external_id`, que leva o id da tentativa) é estornado no provedor; Pix na chave, dinheiro, maquininha e transferência só são registrados (RN-PAG-15). Total ou parcial valem para os dois, porque o RF-PAG-08 fala de "total ou parcial" no painel sem separar meios. Alternativa: só total para o estorno manual; descartada por não ter apoio na regra.
- D2 (muda o comportamento): vários estornos parciais são aceitos até o líquido; cada um cancela o recibo vigente e emite o próximo sufixo (A, B, …), e o total devolve o que resta. Alternativa: um parcial só por pagamento; descartada porque o segundo pedido real (ex.: duas aulas não dadas) ficaria sem caminho.
- D3: o estorno fica em `payment_refund` e o recibo cancelado é derivado dele, sem UPDATE em `receipt` (a V39 o proíbe de propósito); o recibo com sufixo é uma linha nova de `receipt` com o mesmo número. Em `payment` volta só o UPDATE de `status`. Alternativa: coluna `canceled_at` em `receipt` com UPDATE liberado; descartada por abrir a tabela que hoje é só de inserção.
- D4: idempotência pela `key` do cliente, que é o id do estorno e a chave no provedor, como a tentativa de pagamento (`PaymentAttempts`). Alternativa: só travar a linha; descartada porque o duplo clique no parcial estornaria duas vezes.
- D5 (muda o comportamento): pode estornar quem tem cobranças completo na unidade da cobrança, isto é, o Coordenador e o Administrador da unidade, como na linha "Estorno, renegociação, cancelar cobrança" de `02`. O "o Administrador marca" da RN-PAG-15 foi lido como a gestão com essa permissão, não como exclusão do Coordenador.
- D6 (muda o comportamento): a observação do recibo novo é "Estorno parcial de R$ X em dd/mm/aaaa" (data no fuso da unidade), sem o motivo, porque o recibo sai pelo link público; o motivo fica no painel e na auditoria. O recibo cancelado continua abrindo pelo código, com "Recibo cancelado em dd/mm/aaaa", para quem guardou o link saber que ele não vale mais.
- D7 (muda o comportamento): o estorno não manda e-mail (nenhuma regra pede e o RN-COM-12 não tem modelo de estorno); o canvas mostra um e-mail, mas é só histórico. O recibo novo fica no portal e no link. Alternativa: mandar o recibo novo por e-mail; fica como sugestão para Atualizações.
- D8 (muda o comportamento): o "alerta" da contestação é o `payment_alert` `DISPUTE` da tentativa (lido pelo "Precisa de atenção" e pelo painel da plataforma quando existirem) mais a notificação `PAYMENT_DISPUTED` no sino, não urgente, para os Administradores da unidade e os Coordenadores, porque hoje nenhuma tela lê `payment_alert` e o alerta sem leitor não avisaria ninguém. A perda para o aluno estorna com origem `CHARGEBACK`, sem motivo humano e com ator sistema, e devolve a cobrança a `OPEN`; a vitória da academia só resolve o alerta.
- D9: o simulador ganha `refund(id, valor, chave)` (parcial, idempotente; `REFUNDED` só quando soma o total) e `resolveDispute(id, payerWins)` (`DISPUTED` para `CHARGED_BACK` ou `APPROVED`); `PaymentStatus` ganha `CHARGED_BACK`. O `refund(id)` antigo fica como estorno feito pelo provedor fora do sistema, que continua alerta `DIVERGENCE` (D11 da #96).
- D10: o nosso estorno grava na tentativa o estado que a porta devolve (`REFUNDED` só quando a tentativa inteira foi devolvida), para o aviso seguinte do provedor cair em `DUPLICATE` e não em alerta. Numa tentativa com várias cobranças, estornar uma cobrança inteira é um parcial no provedor.
- D11: `amountCents` é obrigatório também no total e tem de ser o líquido do momento (senão 409), para o valor escrito no botão ser o devolvido mesmo que outro estorno tenha acontecido antes.
- D12: sem chave de recurso por organização e sem nota de versão, como a D7 da #102: a Sprint 11 não é liberada aos poucos e vai inteira à `main`.
- D13: Recebimentos do dia, os totais da lista de cobranças e os relatórios não descontam estornos; mostram o recibo vigente. Descontar é mudança de regra de outra tela e fica para quem a especificar.
- D14: rótulos novos da lista `REFUND`: "Pagamento em duplicidade" (`DUPLICATE_PAYMENT`) e "Serviço não prestado" (`SERVICE_NOT_PROVIDED`); os demais reaproveitam os rótulos existentes ("Pedido do aluno", "Valor diferente do devido", "Acordo com o aluno").
- Suposição: o Mercado Pago aceita estorno parcial e informa contestação e resultado pelo aviso (pendência 3 de `00-visao-geral.md`, a conferir antes da Sprint 23). Se não aceitar parcial, o parcial online passa a ser só registro (como o manual) na Sprint 23, sem mudar a tela.
- Suposição: `payment.external_id` dos pagamentos online tem a forma `<id do provedor>:<id da cobrança>` (visto em `PaymentConfirmations.settle`). Se houver pagamento online antigo sem esse formato, ele é tratado como manual.

## Construção

- T1 — arquivos: `V85__payment_refund.sql` (novo), `infra/seed/30-estornos.sql` (novo), `PaymentSchemaIT` (caso `refundSchema` e checks novos em `checksAndOwner`), `SeedDataIT` (recibo 1-A e cancelado) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='PaymentSchemaIT,SeedDataIT' -Djacoco.skip=true` → PaymentSchemaIT 3/3, SeedDataIT 28/28
- T2 — arquivos: `PaymentGateway`, `PaymentStatus`, `SimulatedPaymentGateway`, `IntegrationConfig`, `SimulatedPaymentGatewayTest`, `IntegrationWiringTest` — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='SimulatedPaymentGatewayTest,IntegrationWiringTest'` → 11/11 e 16/16
- T3 — arquivos: `payment/Refunds.java` (novo), `Reasons` (`REFUND` e dois rótulos), `ChargeController` (rota), `ChargeActions` (`refunds`, `refundedCents`, recibo vigente pela visão, `actions.refund`), `docs/openapi.yaml`, `BillingFixtures.clean` (+`payment_refund`), `ChargePanelIT`, `ChargeRefundIT` e `ChargeRefundIsolationIT` (novos) — prova: `verify ... -Dit.test='ChargeRefundIT,ChargeRefundIsolationIT,ChargePanelIT'` → 7/7, 2/2, 3/3; `test -Dtest='OpenApiContractTest,ContractRoutesTest,ReasonsTest'` → 4/4, 3/3, 18/18
- T4 — arquivos: `DailyReceipts`, `PortalPayments`, `PortalFinance`, `PublicReceiptController`, `ReceiptFiles`, `ReceiptPdf`, `docs/openapi.yaml` (sufixo em `PublicReceipt`, Recebimentos, portal), `ReceiptPdfTest`, `PublicReceiptIT`, `PortalFinanceIT`, `PortalPaymentsIT`, `ChargeRefundIT` (`receiptsAfterPartial`) — prova: `test -Dtest=ReceiptPdfTest` → 6/6; `verify ... -Dit.test='PublicReceiptIT,PaymentReceiptIT,DailyReceiptsIT,PortalFinanceIT,PortalPaymentsIT,ChargeRefundIT'` → 3/3, 6/6, 7/7, 6/6, 16/16, 8/8
- T5 — arquivos: `PaymentConfirmations` (contestação, decisão e notificação), `NotificationType.PAYMENT_DISPUTED`, `PaymentDisputeIT` (novo) — prova: `verify ... -Dit.test='PaymentDisputeIT,PaymentConfirmationsIT,PaymentWebhookIT'` → 3/3, 12/12, 3/3
- T6 — arquivos: `charges/types.ts` (`ChargeRefund`, `RefundInput`, recibo com `suffix`/`canceled`, `refundedCents`, `receiptSuffix`), `useChargeActions.ts` (`refundCharge`), `reasons/reasons.ts` (`REFUND`), `usePortalFinance.ts` e `usePortalPayment.ts` (sufixo), `pt-BR.json` (rótulos `DUPLICATE_PAYMENT`, `SERVICE_NOT_PROVIDED`), `mocks/handlers.ts` (estorno, recibo vigente e cancelado, `receiptByCode`, `REFUNDED`), `charge-actions.msw.test.ts` (caso novo) — prova: `cd frontend && npx vitest run src/mocks/charge-actions.msw.test.ts` → 7/7
- T7 — arquivos: `RefundDialog.tsx` e `RefundDialog.test.tsx` (novos), `ChargePanel.tsx` (Estornar, linhas de estorno, recibo com sufixo e "Cancelado"), `ChargePanel.test.tsx`, `usePayment.ts` (`receiptNumber`), `pt-BR.json` — prova: `cd frontend && npx vitest run src/features/charges/RefundDialog.test.tsx src/features/charges/ChargePanel.test.tsx` → 39/39
- T8 — arquivos: `PublicReceiptPage.tsx` e teste (sufixo, observação, "Recibo cancelado em"), `notificationActions.ts`, `useNotifications.ts`, `NotificationPanel.test.tsx`, `routes.test.ts`, `routePattern.test.ts`, `pt-BR.json` (`PAYMENT_DISPUTED`) — prova: `cd frontend && npx vitest run src/features/payments/PublicReceiptPage.test.tsx src/features/notifications/NotificationPanel.test.tsx src/routes.test.ts src/test/routePattern.test.ts src/i18n` → 7 arquivos, 89/89
- T9 — arquivos: `e2e/pagamento.spec.ts` (teste `@critical Estornar parcial e depois o resto`, a 360 px dentro da moldura), `visual/casos.ts` (caso `cobranca-estornar`), referências `visual/referencias/cobranca-estornar-{390,1440}-{claro,escuro}.png` (novas) — prova: `cd frontend && npm run e2e -- e2e/pagamento.spec.ts` → 2/2; `cd frontend && npm run test:visual:docker -- --update-snapshots -g "cobranca-estornar"` → 4/4 (referências criadas e conferidas a olho: resumo, Total/Parcial, valor, aviso, motivo e efeito; 1440 e 390, claro e escuro)

Testes do item (construção, sem regressão): back-end — os sete comandos de prova de T1 a T5 acima, todos verdes; mais `./backend/mvnw -f backend/pom.xml test -Dtest='NotificationsTest,NoVendorNamesTest,OpenApiContractTest,ContractRoutesTest,ReasonsTest'` → verde. Front-end — `npm run lint` e `npm run typecheck` verdes; `npx vitest run src/features/telasCanvas src/components/layout/shell.test.ts src/features/notifications src/i18n` → 569/569; `npx vitest run src/components/tokens.test.ts src/test/baseComponentClasses.test.ts src/test/noInternalAnchors.test.ts src/features/portal src/features/payments src/features/charges src/mocks visual/casos.test.ts` (com outros testes de tema e botão) → 112 arquivos, 1238/1238.

Arquivos contáveis (código, testes, i18n, migração, seed e contrato; sem as 4 imagens do visual nem este arquivo): 58.

Desvios:
- Sem commit por etapa: a skill `construir` não faz commit (mesmo registro da #102, #649, #651 e #652); o commit único é da `entregar`.
- `BillingFixtures.clean` (fixture compartilhada dos ITs de cobrança) ganhou `payment_refund` antes de `receipt`, porque a chave estrangeira do estorno impede o `delete from receipt`; não muda o que os outros ITs provam.
- `PortalPayments` também leva o sufixo nos recibos da tentativa aprovada (`receipts[].suffix`), além da ligação do portal; mesmo nome em todos os recibos do contrato.
- Testes de portal fora da lista de arquivos (`PaymentConfirmed.test.tsx`, `PixPayment.test.tsx`, `PortalChargeLinkDialog.test.tsx`, `PortalFinancePage.test.tsx`) ganharam `suffix: ""` nos dados fictícios, só para o tipo; as telas do portal não mudam (não mostram o sufixo).
- O e2e do estorno foi marcado `@critical` para rodar no comando de prova da T9 (`npm run e2e` só roda `@critical`) e no CI.
- O axe nos dois temas da janela fica no `RefundDialog.test.tsx` (Vitest), como nas outras janelas de ação; o e2e confere moldura, 360 px sem rolagem lateral e o fluxo.
- Pagamentos semeados sem recibo (`m-*` do seed) dão 409 no estorno, porque o estorno exige o recibo vigente; o seed do item usa o pagamento com recibo (`seed-receipt-1`).
- Arquivo baixado do recibo com sufixo: `recibo-<número>-<sufixo>.pdf` sem zeros à esquerda, igual ao `Content-Disposition` do servidor (`recibo-1-A.pdf`).

Referências visuais: geradas só as do caso novo `cobranca-estornar` (390 e 1440, claro e escuro), com `npm run test:visual:docker -- --update-snapshots -g "cobranca-estornar"`; nenhuma outra referência regerada. Limpeza: o script usa o container do teste visual com `--rm`; nenhuma imagem nova ficou.

### Correção da rodada 1

Causa: `produto` (dado fictício de teste sem o campo novo `refunds` do `ChargeDetail`).

- Achado obrigatório (painel quebra com `refunds` ausente no `StudentFinancialTab.test.tsx`) — arquivos: `frontend/src/features/students/StudentFinancialTab.test.tsx` (linha 52, `refunds: []` no detalhe fictício). Busca por outros detalhes fictícios sem `refunds` (`grep -rln "reminders: \[\]"` e `grep -rln "replacedBy"` em `src` e `e2e`): nenhum outro. — prova: `cd frontend && npx vitest run src/features/students/StudentFinancialTab.test.tsx --maxWorkers=2` → 12/12; `npm run lint` → 0; `npm run typecheck` → 0
- Sugestões da verificação (fuso da data de cancelamento na página pública; `and status = 'PAID'` no `chargeBack`): opcionais, não aplicadas.
- `TeacherNewPage.test.tsx` CA5 (instável, fora do item): não tocado.

Testes do item nesta rodada: os acima; a regressão (`npm test`) é da verificação.

### Correção da entrega

Causa: `produto` (cobertura de 100% de linhas em `src/features/charges/**` no `test:cov` do CI: `ChargePanel.tsx` 345 e `RefundDialog.tsx` 104 sem teste).

- Linhas sem cobertura (fechar a janela "Estornar" pelo Esc: `onOpenChange` do `Modal` e `onClose` do painel) — arquivos: `frontend/src/features/charges/ChargePanel.test.tsx` (caso "RF-PAG-08 CA1" passa a fechar a janela com Esc e conferir que ela some) — prova: `cd frontend && npx vitest run src/features/charges --coverage --coverage.include='src/features/charges/**' --coverage.reporter=text` → 13 arquivos, 148/148; linhas 100% na pasta (`ChargePanel.tsx` 100, `RefundDialog.tsx` 100); `npm run lint` → 0; `npm run typecheck` → 0

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 10/12/2026, estado 5f1bdd138917efe1a7d814a79c5524c9b0ac7c5c

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `ChargePanelIT` (paga: `actions.refund` true; parcela, original renegociada e cancelada: false) e `ChargeRefundIT.notPaid` (aberta, cancelada, renegociada, em conferência, estornada: false); `ChargePanel.test.tsx` "RF-PAG-08 CA1" (botão abre a janela) e o caso da paga sem `refund` (botão ausente) |
| CA2 | PASSOU | `ChargeRefundIT` "CA2" verde |
| CA3 | PASSOU | `ChargeRefundIT` "CA3, CA12" verde (0153-A, 0153-B, total, aviso seguinte repetido) |
| CA4 | PASSOU | `ChargeRefundIT` "CA4, CA5" verde; MSW em `charge-actions.msw.test.ts` (400 por campo, 409 no total diferente) |
| CA5 | PASSOU | `ChargeRefundIT` "CA4, CA5" verde |
| CA6 | PASSOU | `ChargeRefundIT.notPaid` verde |
| CA7 | PASSOU | `ChargeRefundIT.providerDown` verde (falha e desligado: 503, nada gravado) |
| CA8 | PASSOU | `ChargeRefundIT.idempotent` verde (mesma chave sem novo estorno nem auditoria; outra cobrança 409; dois parciais simultâneos: 200 e 400) |
| CA9 | PASSOU | `ChargeRefundIsolationIT` 2/2 (403 Professor/Aluno/Responsável, 401, 404 outra unidade e outra organização) |
| CA10 | PASSOU | `ChargeRefundIT.receiptsAfterPartial`, `ReceiptPdfTest` (issue 104, CA10), `PublicReceiptPage.test.tsx` (sufixo, observação, "Recibo cancelado em"); o e-mail lê `receipt_pdf_data` (valor líquido pelo `coalesce`) |
| CA11 | PASSOU | `PortalFinanceIT.history`, `PortalPaymentsIT.link` e `ChargeRefundIT.receiptsAfterPartial` (Recebimentos com uma linha, recibo vigente) |
| CA12 | PASSOU | `ChargeRefundIT` "CA3, CA12"; `ChargePanel.test.tsx` "RF-PAG-08 CA12"; e2e `@critical Estornar parcial e depois o resto` |
| CA13 | PASSOU | `PaymentDisputeIT` "CA13" verde |
| CA14 | PASSOU | `PaymentDisputeIT` "CA14" (as duas decisões) verde |
| CA15 | PASSOU | `SimulatedPaymentGatewayTest` (issue 104, CA15) no `mvnw test` verde |
| CA16 | PASSOU | `RefundDialog.test.tsx` (total, parcial, 400 no campo, 409 no alto, mesma chave) e e2e verde |
| CA17 | PASSOU | e2e a 360 px dentro da moldura sem rolagem lateral; axe nos dois temas no `RefundDialog.test.tsx`; visual `cobranca-estornar` 4/4 contra a referência commitada; `npm run lint` (texto literal) verde |

Comandos (logs em `C:\Users\natha\AppData\Local\Temp\claude\s\788954915605\scratchpad\v104\`):
- `./backend/mvnw -f backend/pom.xml test` → exit 0 (`be-test.log`)
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='ChargeRefundIT,ChargeRefundIsolationIT,PaymentDisputeIT,ChargePanelIT,SeedDataIT,PaymentSchemaIT,PortalPaymentsIT,PublicReceiptIT,PortalFinanceIT' -Djacoco.skip=true` → 72/72, BUILD SUCCESS (`be-it.log`)
- `cd frontend && npm run lint` → 0; `npm run typecheck` → 0; `npm run build` → 0
- `cd frontend && npm test` → **2 falhas** em 3713 (314 arquivos): `StudentFinancialTab.test.tsx` CA9 e `TeacherNewPage.test.tsx` CA5 (`fe-test.log`)
- `npx vitest run src/features/students/StudentFinancialTab.test.tsx --maxWorkers=2` ×3 → falhou nas 3 (`TypeError: Cannot read properties of undefined (reading 'map')`)
- `npx vitest run src/features/teachers/TeacherNewPage.test.tsx --maxWorkers=2` ×3 → 18/18 nas 3
- `cd frontend && npm run e2e -- e2e/pagamento.spec.ts` → 2/2 (inclui `@critical Estornar parcial e depois o resto`)
- `cd frontend && npm run test:visual:docker -- -g "cobranca-" --workers=2` (sem `--update-snapshots`) → 24/24
- Visual por caso: `cobranca-estornar` → passou (4/4); `cobranca-painel` → passou; `cobranca-cancelar` → passou; `cobranca-registrar` → passou; `cobranca-renegociar` → passou; `cobranca-avulsa` → passou. Container com `--rm`; nenhuma imagem nem container novo ficou.

Achados:
- obrigatório, código, `frontend/src/features/charges/ChargePanel.tsx` (`{d.refunds.map(...)}` em "Origem e histórico") com o dado fictício de `frontend/src/features/students/StudentFinancialTab.test.tsx` (linha 52, detalhe sem `refunds`) — esperado: `npm test` verde (regressão local reduzida da verificação); observado: o caso "CA9: cobrança em conferência tem Abrir e abre o painel da cobrança" falha sempre, porque o painel quebra com `TypeError: Cannot read properties of undefined (reading 'map')` e não abre; evidência: 3 de 3 execuções isoladas falharam, e o teste não falha sem o item (o campo `refunds` é novo); corrigir: acrescentar `refunds: []` ao detalhe fictício da linha 52 do `StudentFinancialTab.test.tsx` (como foi feito nos testes de portal), e procurar outros dados fictícios de `ChargeDetail` sem `refunds` (`grep -rln "reminders: \[\]" frontend/src`); rodar de novo `npm test`.
- sugestão, código, `frontend/src/features/payments/PublicReceiptPage.tsx` (`formatDate(r.canceledAt ?? "")`) — a data do cancelamento sai no fuso do navegador, e o PDF a escreve no fuso da unidade; perto da meia-noite as duas podem diferir em um dia.
- sugestão, código, `backend/src/main/java/br/com/ctcore/payment/Refunds.java` (`chargeBack`) — `update charge set status = 'OPEN'` não confere a situação gravada da cobrança antes de reabrir; hoje só uma cobrança paga tem pagamento `CONFIRMED`, então não há caso conhecido, mas um `and status = 'PAID'` deixaria a regra explícita.

Instáveis:
- `src/features/teachers/TeacherNewPage.test.tsx` › "CA5: a trilha é Pessoas › Professores › Novo professor e Cancelar volta à lista com a consulta, sem gravar": falhou 1 vez em 4 (só na suíte inteira; 3/3 verde isolado). Fora do item (o item não toca professores).

### Rodada 2 — OK — 10/12/2026, estado 3922749ff8cbcaeac964fcc0b7d4cd7ef6a65e7f

Diff desde a rodada 1 (`5f1bdd13…` → `3922749f…`): só `frontend/src/features/students/StudentFinancialTab.test.tsx` (`refunds: []` no detalhe fictício) e este arquivo.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA16 | PASSOU | mantido da rodada 1 (código do produto não mudou); `mvnw test`, ITs do item, `npm test`, e2e e visual rodados de novo e verdes |
| CA17 | PASSOU | mantido da rodada 1; e2e `pagamento.spec.ts` 2/2 e visual `cobranca-estornar` 4/4 de novo |

Achado obrigatório da rodada 1 (`StudentFinancialTab.test.tsx` sem `refunds`): corrigido; `npm test` 3713/3713, o caso CA9 do arquivo verde.

Comandos (logs em `C:\Users\natha\AppData\Local\Temp\claude\s\788954915605\scratchpad\v104r2\`):
- `./backend/mvnw -f backend/pom.xml test` → exit 0 (`be-test.log`)
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='ChargeRefundIT,ChargeRefundIsolationIT,PaymentDisputeIT,ChargePanelIT,SeedDataIT,PaymentSchemaIT,PortalPaymentsIT,PublicReceiptIT,PortalFinanceIT' -Djacoco.skip=true` → 72/72, BUILD SUCCESS (`be-it.log`)
- `cd frontend && npm run lint` → 0; `npm run typecheck` → 0; `npm run build` → 0
- `cd frontend && npm test` → 314 arquivos, 3713/3713 (`fe-test.log`)
- `cd frontend && npm run e2e -- e2e/pagamento.spec.ts` → 2/2 (`e2e.log`)
- `cd frontend && npm run test:visual:docker -- -g "cobranca-" --workers=2` (sem `--update-snapshots`) → 24/24 (`visual.log`)
- Visual por caso: `cobranca-estornar` → passou; `cobranca-painel` → passou; `cobranca-cancelar` → passou; `cobranca-registrar` → passou; `cobranca-renegociar` → passou; `cobranca-avulsa` → passou. Container com `--rm`; nenhum container nem imagem novo ficou.

Achados:
- nenhum obrigatório. As duas sugestões da rodada 1 (fuso da data de cancelamento na página pública; `and status = 'PAID'` no `chargeBack`) continuam opcionais e não aplicadas.

Instáveis: nenhum nesta rodada (`TeacherNewPage.test.tsx` CA5 passou na suíte inteira).

### Rodada 3 — OK — 10/12/2026, estado 04f02c93078a90d114ad8d5cf472a756b129ebf9

Diff desde a rodada 2 (`3922749f…` → `04f02c93…`): `frontend/src/features/charges/ChargePanel.test.tsx` (caso "RF-PAG-08 CA1" fecha a janela "Estornar" com Esc e confere que ela some), `specs/backlog.md` (linha da #104 como feito, da `entregar`) e este arquivo. Nenhum código de produto nem do back-end mudou.

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | mantido da rodada 1; o caso "RF-PAG-08 CA1" do `ChargePanel.test.tsx` agora também fecha a janela com Esc, verde |
| CA2 a CA17 | PASSOU | mantido da rodada 1 (código não mudou); `npm test`, e2e `pagamento.spec.ts` e visual `cobranca-*` rodados de novo e verdes |

Falha do CI da entrega (`test:cov`, 100% de linhas em `src/features/charges/**`, `ChargePanel.tsx` 345 e `RefundDialog.tsx` 104): corrigida; `npx vitest run src/features/charges --coverage --coverage.include='src/features/charges/**'` → 13 arquivos, 148/148, linhas 100% na pasta (`ChargePanel.tsx` 100, `RefundDialog.tsx` 100). A regra do `vite.config.ts` para a pasta é só de linhas. O `test:cov` inteiro fica para o CI.

Comandos (logs em `C:\Users\natha\AppData\Local\Temp\claude\s\788954915605\scratchpad\v104r3\`):
- `cd frontend && npm run lint` → 0; `npm run typecheck` → 0; `npm run build` → 0
- `cd frontend && npx vitest run src/features/charges --coverage --coverage.include='src/features/charges/**' --coverage.reporter=text` → 148/148, linhas 100% (`cov.log`)
- `cd frontend && npm test` → 314 arquivos, 3713/3713
- `cd frontend && npm run e2e -- e2e/pagamento.spec.ts` → 2/2 (`e2e.log`)
- `cd frontend && npm run test:visual:docker -- -g "cobranca-" --workers=2` (sem `--update-snapshots`) → 24/24 (`visual.log`)
- Visual por caso: `cobranca-estornar` → passou; `cobranca-painel` → passou; `cobranca-cancelar` → passou; `cobranca-registrar` → passou; `cobranca-renegociar` → passou; `cobranca-avulsa` → passou. Container com `--rm`; nenhum container nem imagem novo ficou.
- Back-end: lado não tocado nesta rodada (diff só de teste do front); `mvnw test` e ITs do item mantidos da rodada 2 (mesmo código) e verdes no CI do PR #886.

Achados:
- nenhum obrigatório. As duas sugestões da rodada 1 continuam opcionais e não aplicadas.

Instáveis: nenhum nesta rodada.

## Entrega

Muda: estorno total ou parcial de cobrança paga, no painel da cobrança (RF-PAG-08). Pagamento online é devolvido pela porta de pagamento (simulador até a Sprint 23, RN-PAG-14); Pix na chave, dinheiro, maquininha e transferência são só registrados (RN-PAG-15). No total, a cobrança fica "Estornada" e o recibo é cancelado; no parcial, a cobrança segue "Paga", o recibo é cancelado e nasce outro com o valor líquido, sufixo (0153-A) e a observação do estorno. A linha do estorno aparece em "Origem e histórico"; há tipo novo de notificação e a janela "Estornar" (caso visual `cobranca-estornar`).

Verificado (rodada 3, OK, estado 04f02c93): `mvnw test` verde e ITs do item 72/72 (rodada 2, código de back-end não mudou desde então); `npm run lint`, `typecheck` e `build` verdes; `npm test` 3713/3713; cobertura da pasta `src/features/charges` 100% de linhas; e2e `pagamento.spec.ts` 2/2; visual `cobranca-*` 24/24 sem `--update-snapshots`.

Decisões que quem lê precisa saber: D10 (o estorno grava na tentativa o estado que a porta devolve, para o aviso seguinte do provedor cair em `DUPLICATE`); D14 (rótulos novos do motivo: "Pagamento em duplicidade" e "Serviço não prestado").

Limitações (fora do escopo, conforme a especificação): totais de Recebimentos do dia, lista de cobranças e relatórios não descontam estornos (D13); sem e-mail de estorno (D7); boleto (#101) e débito automático (#103) de fora; conexão real do provedor só na Sprint 23.

Registro: a rodada 1 (CORRIGIR_CODIGO, `StudentFinancialTab.test.tsx` sem `refunds`) foi corrigida na construção; categoria `produto`. A falha do CI do PR #886 no `test:cov` (cobertura de linhas da pasta `charges` em 99,69%: Esc da janela "Estornar" sem teste) foi corrigida na rodada 3 da verificação; categoria `produto`.

CI do PR #886 (commit 18555b3f, run 48669721394): `frontend` falhou no `npm run test:cov`, com a regra de 100% de linhas em `src/features/charges/**` (medido 99,69%). Os 314 arquivos de teste passaram; a falha é só de cobertura. Linhas sem cobertura: `ChargePanel.tsx` 345 (renderização de `RefundDialog` no painel) e `RefundDialog.tsx` 104 (`onOpenChange` do Modal, fechar pelo X ou Esc). Causa: item novo sem teste desses dois caminhos. Demais jobs verdes (`backend`, `e2e`, `visual` 1/2 e 2/2, `image-*`, `security`); `ci-gate` vermelho. Categoria `produto`.
