# 1265 — Resumo do mês e recebimentos: devolução muda o mês errado ou não aparece

Origem: issue #1265 (RF-COB-08, RF-CPG-03, RF-INI-01, RF-INI-02). Branch: `item/1265-devolucao-no-mes-certo`, sobre a da #1278 (PR #1303).

Tempos: especificar 0 (plano aprovado) · construir 30 · verificar 0 (testes ficam para o CI)

**Depende dos PRs #1303 (base da branch) e #1262.** O texto da devolução nas regras só existe no #1262; este item não edita `docs/especificacao`.

**Avisar no PR:** ao publicar, meses já fechados mudam uma vez. Um estorno total antigo, que hoje some do mês em que o dinheiro entrou, volta para esse mês e passa a sair no mês da devolução.

## 1. Objetivo

A devolução, parcial ou total, desconta no dia em que aconteceu, em linha própria ("Devolvido"), sem mudar o recebido do dia de origem. Resumo do mês, Recebimentos, Início do Coordenador e Início do Administrador fazem a mesma conta.

Fora do escopo: migração e seed; relatórios (#953); data da devolução no provedor; dinheiro sem baixa; "Pago no ano" da ficha e totais de Cobranças.

## 2. Requisitos

- R1: entrou = todo pagamento (confirmado ou estornado depois), no dia de `paid_at` no fuso da unidade.
- R2: devolvido = toda linha de `payment_refund`, no dia de `refunded_at` no fuso da unidade.
- R3: recebido = entrou menos devolvido; pode ser negativo. A quantidade de pagamentos não diminui com a devolução.
- R4: a conta é uma só (`payment/ReceivedMoney`) nos quatro lugares.
- R5: a devolução segue o meio do pagamento original e não é de nenhuma pessoa.
- R6: sem devolução no período, as quatro telas ficam como antes.

## 3. Critérios de aceite

- CA1 (R1, R2): pago em dezembro e devolvido em janeiro, total ou parcial: dezembro não muda e janeiro mostra a devolução.
- CA2 (R3): a parcial desconta só a parte; duas parciais e a total somam o valor do pagamento.
- CA3 (R4): com total, parcial e contestação perdida, os quatro lugares mostram o mesmo número para o mesmo período.
- CA4: isolamento entre organizações (filtro e RLS de `payment_refund`), OpenAPI e MSW com os campos novos.
- CA5 (R5, R6): linha "Devolvido" nas tabelas, meio só com devolução com cartão próprio, período só com devolução não é vazio.
- CA6: telas a partir de 360 px e axe.

## 4. Plano técnico

- Servidor: `payment/ReceivedMoney` (nova: `between`, `perUnit`, `lines`), usada por `PayableSummaries`, `DailyReceipts`, `CoordinatorHome` e `AdministratorHome`; o SQL antigo do recebido saiu dos quatro. O alcance por unidade e organização continua o de cada um.
- Contrato: `DailyReceipts` ganha `refundedCents` e `netCents` (`totalCents` segue sendo o que entrou) e `byMethod[].refundedCents`; `PayableMonthTotals` e `CoordinatorHome` ganham `refundedCents`; `AdministratorHome`, `refundedTodayCents`. Os recebidos líquidos perderam o `minimum: 0`.
- Telas: `signedMoney` foi para `lib/format`; MSW de Recebimentos soma `refunds[]` pelo dia.

Telas que este item pode mudar: Recebimentos, Resumo do Mês, Início do Coordenador e Início do Administrador.

## 5. Tarefas

- [x] T1: `ReceivedMoney`, ajudante `BillingFixtures.refund`, os quatro lugares, OpenAPI e testes do servidor — CA1 a CA4.
- [x] T2: quatro telas, textos, MSW, testes do front, e2e e dois casos visuais — CA5, CA6.

## 6. Decisões

- D1: o número grande é o líquido, com "Devolvido" em linha própria.
- D2: a devolução vai ao meio do pagamento original e a nenhuma pessoa, em linha única (o banco não guarda o meio da volta).
- D3: na devolução feita no provedor vale o momento em que o ctcore registrou (a porta não traz a data); aviso atrasado na virada do mês cai no mês seguinte.
- D4: o Resumo do mês segue incluindo unidade desativada e o Início não: é alcance, não conta.
- D5: contestação perdida conta como Devolvido no dia da decisão; a cobrança paga de novo entra na data do novo pagamento.
- D6: pagamento em dobro ou sem baixa fica fora dos dois lados, como antes.
- D7: a devolução não diminui a quantidade de pagamentos.
- D8: "Pago no ano" da ficha e os totais de Cobranças ficam fora (mostram valor de cobrança e não descontam a parcial). Anotar na #1296.
- Construção: nas notas dos cartões com devolução, cada parte não quebra por dentro (o valor não se solta do "R$"); a quebra é no "·".

## Construção

- Servidor: `payment/ReceivedMoney.java` (novo), `payment/DailyReceipts.java`, `payable/PayableSummaries.java`, `home/{CoordinatorHome,AdministratorHome}.java`, `docs/openapi.yaml`.
- Testes do servidor: `ReceivedMoneyIT` (novo), `BillingFixtures`, `ChargeRefundIT`, `DailyReceiptsIT`, `DailyReceiptsIsolationIT`, `PayableSummaryIT`, `PayableSummaryIsolationIT`, `CoordinatorHomeIT`, `AdministratorHomeIT`.
- Front: `features/charges/{DailyReceiptsPage.tsx,receiptRows.ts,types.ts}`, `features/payables/{PayablesSummaryPage.tsx,summaryFormat.ts,types.ts}`, `features/home/{CoordinatorHomePage,AdministratorHomePage}.tsx`, `lib/format.ts`, `i18n/pt-BR.json`, `mocks/{handlers,payables}.ts`, testes, `e2e/{cobrancas,inicio-coordenador}.spec.ts`, `visual/casos.ts`.

## Verificação

Rodou local:

| Comando | Resultado |
|---|---|
| `mvnw -q test-compile` (Maven em container) | compilou |
| `npm run lint` e `npm run typecheck` (depois da última edição do front) | passaram |
| `bash infra/scripts/numeracao.sh` | passou |
| `test:visual:docker -- --update-snapshots -g "cobrancas-recebimentos-devolvido\|contas-a-pagar-resumo-devolvido"` | 8 imagens novas, conferidas uma a uma |

Não rodou local; fica para o CI: todos os testes do servidor (`mvnw test` e os `*IT`), JaCoCo (100% em `payment` e `payable`), Vitest (inclusive `test:estrutura` e os testes novos), `npm run build`, e2e (o caso novo de `cobrancas.spec.ts` nunca rodou) e a conferência visual sem atualizar dos casos existentes.

Referências visuais: `cobrancas-recebimentos-devolvido` (4) e `contas-a-pagar-resumo-devolvido` (4), novas. Nenhuma existente foi regerada. O Início não ganhou caso visual; a nota é provada nos testes de tela.
