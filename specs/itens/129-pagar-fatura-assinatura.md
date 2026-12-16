# 129 — RF-ASS-02 · Pagar fatura da assinatura

Origem: issue #129 (marco 1.0, módulo: assinatura) e `docs/especificacao/16-assinatura.md` (RF-ASS-02, RN-ASS-08, 22, 24). Branch: `item/129-pagar-fatura-assinatura`.
Tempos: especificar 2 · construir 12 · verificar 23 (regressão 20) (1) · entregar 2 (1)

## 1. Objetivo

Fechar o RF-ASS-02: o Coordenador paga a fatura em aberto por cartão, Pix ou boleto, e o valor cobrado é a base mais as vagas pelo pico do ciclo anterior, menos o maior desconto válido (RN-ASS-22, 24); pagar devolve o acesso na hora (RN-ASS-08).

**A maior parte já está feita e em `dev`.** O servidor nasceu na #127 (`InvoicePayments`, `Invoicing`, `Discounts`, `SeatPeaks`, rota `POST /subscription/invoices/{id}/payments`, OpenAPI, MSW, `SubscriptionBillingIT`, `SubscriptionIsolationIT`, `SubscriptionGuardIT`) e a tela de pagar (`PayInvoiceDialog`, aba Faturas, e2e `assinatura.spec.ts`) na #128. Este item não refaz nada disso: ele **confere** o que existe contra a issue e fecha as duas lacunas achadas na leitura (D1):

1. a janela de pagar mostra só o total; a issue pede o valor como composição (base, vagas, desconto), então a janela passa a mostrar a conta que gerou o total;
2. nenhum teste cita o código RF-ASS-02 nem prova, no ato de pagar, que o valor cobrado é o do maior abatimento com cupom e desconto do painel juntos (o CA6 da #127 prova a geração da fatura, não a cobrança).

Fora do escopo: troca de cartão, dados de cobrança e cancelamento (#128); faixa e somente leitura no front (#130, #131); conexão real com o provedor (Sprint 23); notas de versão (D3).

## 2. Requisitos

- R1: a fatura em aberto é paga por cartão, Pix ou boleto, só pelo Coordenador, de forma idempotente, e a cobrança sai com o total gravado na fatura (RF-ASS-02, RN-ASS-06) — já existe; ganha teste nomeado com o código.
- R2: com cupom e desconto do painel válidos no mesmo ciclo, a fatura usa só o maior abatimento, nunca fica negativa, e o valor enviado à porta de pagamento é esse total (RN-ASS-24).
- R3: o total cobrado é base mais vagas do pico do ciclo anterior menos o desconto; vaga incluída no ciclo corrente não entra na fatura em aberto (RN-ASS-22) — já existe; ganha teste do total cobrado.
- R4: pagar uma fatura de assinatura em atraso, somente leitura ou suspensa devolve o acesso completo na hora, sem ação da equipe (RN-ASS-08) — já existe; ganha teste nomeado também para Suspensa.
- R5: a janela de pagar mostra a composição da fatura: base, vagas (quantidade e valor), desconto (só se houver) e total, com os mesmos rótulos do recibo (D1).
- R6: a janela mantém os quatro estados, funciona a partir de 360 px, passa no axe nos dois temas e seus textos ficam em `pt-BR.json`.

## 3. Critérios de aceite

- CA1 (R1): dada fatura aberta, quando o Coordenador paga por Pix, boleto e cartão (aprovado, recusado), então a porta recebe o total da fatura; recusado mantém a fatura aberta; a mesma `Idempotency-Key` não cobra de novo; Administrador, Professor, Aluno e outra organização recebem 403 ou 404 (testes `RF-ASS-02` no `SubscriptionBillingIT` e no `SubscriptionIsolationIT`).
- CA2 (R2): dado desconto do painel de 10% e cupom de R$ 40 no mesmo ciclo, pico 3, base 15000 e vaga 5000, quando o Coordenador paga, então o valor cobrado na porta é 26000 (o abatimento é o de R$ 40, não 10% nem os dois); dado desconto fixo acima do subtotal, então a fatura de R$ 0 nasce paga e a porta não é chamada.
- CA3 (R3): dado Administrador incluído depois do fechamento do ciclo anterior, quando a fatura do ciclo corrente está aberta e é paga, então o valor cobrado não inclui a vaga nova; a fatura seguinte inclui.
- CA4 (R4): dada assinatura Em atraso, Somente leitura e Suspensa, quando a fatura é paga, então a situação volta a Ativa, a escrita da gestão e o portal respondem 2xx na mesma sessão, sem a tarefa diária.
- CA5 (R5): dada fatura com base 9900, 2 vagas de 2900 e desconto 1000, quando a janela de pagar abre, então mostra Base, Vagas (2 × valor), Desconto e Total; sem desconto, a linha de desconto não aparece.
- CA6 (R6): a janela passa no axe a 360 px nos dois temas e o teste de textos (`textos.test.ts`, `tone.test.ts`) segue verde.

## 4. Plano técnico

- Banco: não muda. Servidor, OpenAPI e MSW: não mudam (rota, contrato e handler existem e batem; conferir só que `SubscriptionInvoice` já traz `baseCents`, `seats`, `seatUnitCents`, `seatsCents`, `discountCents`, o que a janela precisa).
- Servidor (só testes): em `backend/src/test/java/br/com/ctcore/subscription/SubscriptionBillingIT.java`, acrescentar (a) teste `RF-ASS-02 (RN-ASS-24)`: cupom fixo e desconto percentual do painel, `pay.pay` por Pix, e conferir o valor recebido pela porta simulada (consultar a cobrança pelo `gateway.consult` ou o `total_cents` e `gateway_charge_id` da fatura, como os testes vizinhos fazem) igual a 26000; (b) teste `RF-ASS-02 (RN-ASS-22)`: Administrador incluído após o fechamento não entra no total cobrado; (c) `RN-ASS-08`: variante Suspensa do `refusedAndRecovery` (hoje cobre Somente leitura). Reutilizar `opened()`, `create(...)`, `coordinator(...)`, `discounts.grant`, `clock.day`.
- Interface: `frontend/src/features/subscription/PayInvoiceDialog.tsx`: abaixo do período e acima do total, listar base, vagas, desconto e total com as chaves de `subscription.receipt.*` já usadas por `ReceiptDialog.tsx` (ou chaves `subscription.pay.*` novas, se o rótulo do recibo não servir), `formatCurrency`, componentes base e tokens (nada de classe de cor solta; `baseClassNames` em `baseComponentClasses.test.ts`). Quando o bloco for igual ao do recibo e do Resumo, extrair para um componente pequeno em `features/subscription/` só se já houver duplicação de três usos; senão, `Line` local. Texto novo em `frontend/src/i18n/pt-BR.json`.
- Testes de tela: `frontend/src/features/subscription/InvoicesTab.test.tsx` ganha o CA5 (com e sem desconto) usando `testSetup.tsx`; o axe do CA6 já existe nesse arquivo (linha 141) e passa a cobrir o bloco novo.
- Visual: o caso visual da janela de pagar, se existir em `frontend/visual`, muda; regerar só ele (`npm run test:visual:docker -- --update-snapshots -g "<caso>"`) e listar no PR. Se não existir caso, a tela da issue (Configurações › Assinatura) já tem o da #128 e a janela não é capturada: não criar caso novo.
- Riscos: janela mais alta a 360 px (conferir rolagem); `textos.test.ts` reprova texto fora do padrão; o teste do servidor depende de como a porta simulada expõe o valor cobrado (conferir `PaymentCharge.amountCents`).
- Telas que este item pode mudar: só a janela "Pagar Fatura" dentro de Configurações › Assinatura › Faturas. Nenhuma outra.

## 5. Tarefas

- [x] T1: testes de servidor em `SubscriptionBillingIT` (cobrança com maior abatimento, vaga nova fora da fatura em aberto, acesso devolvido na Suspensa) com `RF-ASS-02` e `RN-ASS-08` no nome — cobre CA1, CA2, CA3, CA4 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=SubscriptionBillingIT -Djacoco.skip=true`
- [x] T2: `PayInvoiceDialog` mostra a composição da fatura e `pt-BR.json` ganha o que faltar — cobre CA5, CA6 — prova: `cd frontend && npx vitest run src/features/subscription/InvoicesTab.test.tsx` e `npx vitest run src/test/baseComponentClasses.test.ts`
- [x] T3: conferência do restante da issue sem mudar código: `SubscriptionIsolationIT` (perfis e organizações no pagamento), `OpenApiContractTest` e `ContractRoutesTest`, `subscription.msw.test.ts`, e2e `assinatura.spec.ts`, anotando no arquivo do item o que passou — não cobre critério novo: prova que o "Pronto quando" já valia — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` e `cd frontend && npx vitest run src/mocks/subscription.msw.test.ts`
- Lint e tipos em `frontend/` (`npm run lint && npm run typecheck`) fecham a construção; a regressão e o visual ficam para a verificação e o CI.

## 6. Decisões

- D1 (decidido pelo agente; não muda regra de negócio): a issue pede "valor = base + vagas − desconto", e o servidor já cobra assim. Em vez de abrir item novo ou fechar sem entrega, o item mostra a composição na janela de pagar e prova a cobrança com testes nomeados. Alternativa: fechar a #129 como já entregue pela #127 e #128; descartada porque deixaria RF-ASS-02 sem teste que cite o código e o valor cobrado sem prova no ato de pagar, que o "Pronto quando" exige.
- D2: o texto da issue cita "RF-ASS-02, RN-ASS-08" como códigos a testar e "RN-ASS-22, 24" como regras; os quatro ganham teste com o código no nome (RN-ASS-22 e 24 já têm teste da #127; entra só o da cobrança).
- D3: "Recurso nasce desligado por organização" não se aplica (a sprint não é de recurso liberado aos poucos). Notas de versão: a mudança visível é só a composição na janela de pagar; nota fica a cargo do painel (RF-PNL-08, Sprint 15), sem entrada neste item. Se a #128 já tinha pedido nota, nada muda.
- D4: não há migração, rota nem handler novos, então não há risco de número repetido (`numeracao.sh`) nem de OpenAPI desatualizado.
- Suposição: a porta de pagamento simulada permite ler o valor recebido; se não permitir, o teste compara `total_cents` da fatura e o `amountCents` de `gateway.consult(gateway_charge_id)`.

## Construção

- T1 — arquivos: `backend/src/test/java/br/com/ctcore/subscription/SubscriptionBillingIT.java` (3 testes novos e `charged()`: `chargesBestDiscount` RF-ASS-02/RN-ASS-24 com porta recebendo 26000 e Pix repetido; `newSeatOutsideOpenInvoice` RF-ASS-02/RN-ASS-22; `paymentRestoresAccess` RF-ASS-02/RN-ASS-08 em Em atraso e Suspensa) — prova: `mvnw verify -Dit.test=SubscriptionBillingIT -Djacoco.skip=true` → 13 testes, 0 falhas
- T2 — arquivos: `frontend/src/features/subscription/PayInvoiceDialog.tsx` (base, vagas, desconto só se houver, reutilizando `Line` e as chaves `subscription.receipt.*`, sem texto novo), `InvoicesTab.test.tsx` (2 testes CA5) — prova: `npx vitest run InvoicesTab.test.tsx baseComponentClasses.test.ts src/i18n` → 27 passaram; o axe a 360 px nos dois temas (CA6) já existente segue verde
- T3 — conferência sem mudar código: `SubscriptionIsolationIT` → 4 passaram; `OpenApiContractTest,ContractRoutesTest` → 7 passaram; `subscription.msw.test.ts` → passou; e2e `assinatura.spec.ts` fica para a verificação.
Testes do item: os acima, todos verdes; `npm run lint` e `npm run typecheck` sem erro.
Desvios: (b) do plano pedia Administrador incluído após o fechamento; o teste grava a linha em `admin_seat_log` com data de junho, porque o gatilho usa o relógio real do banco e não o `MutableClock`. Teste de vagas usa `seats.peak` para provar que a fatura seguinte inclui.
Referências visuais: nenhuma regerada (a janela de pagar não tem caso visual; não verificado se existe — conferir na verificação).
Não é do item: nada.

## Verificação

### Rodada 1 — OK — 2026-12-16, estado 38d9cd04f9983a15ffd7f1f3cb8c9fdb685a4897 (working tree sobre origin/dev, 3 arquivos de produto/teste + arquivo do item)

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `SubscriptionBillingIT` 13 e `SubscriptionIsolationIT` 4 passaram (RF-ASS-02: Pix, boleto, cartão, idempotência, perfis, outra organização) |
| CA2 | PASSOU | `chargesBestDiscount`: porta recebe 26000, Pix repetido não cobra de novo; fatura R$ 0 já coberta na #127 |
| CA3 | PASSOU | `newSeatOutsideOpenInvoice`: fatura aberta 15000, seguinte 20000 |
| CA4 | PASSOU | `paymentRestoresAccess`: Em atraso e Suspensa voltam a ACTIVE |
| CA5 | PASSOU | `InvoicesTab.test.tsx` dois testes CA5 (com e sem desconto) verdes |
| CA6 | PASSOU | axe 360 px dois temas em `InvoicesTab.test.tsx`; `npm test` inclui textos/tone |

Comandos: `npm run lint`, `typecheck`, `build` ok; `mvnw test` 218 ok; ITs acima 17 ok; `npm test` 4091 de 4092 (1 falha); e2e `assinatura.spec.ts` 1 passou; visual `-g configuracoes-assinatura` 12 passaram (a janela de pagar não tem caso visual; nenhuma referência regerada).
Instáveis: `StepStudent.test.tsx` "CA4 (item 659)" falhou 1 vez na suíte inteira (não relacionado ao item) e passou 3 de 3 isolado (15 testes); fora do diff do item.
Achados: nenhum obrigatório.
- sugestão, código, `PayInvoiceDialog.tsx` — importa `Line` de `SummaryTab` (acoplamento entre abas); aceitável, extrair se surgir novo uso.

## Entrega

O RF-ASS-02 já estava na `dev` (#127 e #128). Este item fecha as duas lacunas: a janela de pagar mostra a composição da fatura (base, vagas, desconto só se houver, total) com as chaves `subscription.receipt.*` já existentes, e a cobrança ganha teste nomeado com o código (RF-ASS-02, RN-ASS-22, RN-ASS-24 e RN-ASS-08).

Verificado na rodada 1 (estado `38d9cd04`): CA1 a CA6 passaram. `SubscriptionBillingIT` 13 testes, `SubscriptionIsolationIT` 4, `InvoicesTab.test.tsx` com CA5 e axe a 360 px nos dois temas, lint, typecheck e build ok. Nenhuma referência visual regerada: a janela não tem caso visual.

Decisões: D1 (composição na janela, sem regra nova) e D4 (sem migração, rota ou contrato novos), ambas em "Decisões".

Falha observada, fora do item: `StepStudent.test.tsx` "CA4 (item 659)" falhou 1 vez na suíte inteira e passou 3 de 3 isolado. Registrado na verificação; não é do item.

Limitação: a janela de pagar não tem caso visual, então o visual do item não é prova; a prova é o axe e os testes de tela.

Base `origin/dev` não avançou desde a verificação: sem merge, sem regressão local nova (a regressão completa é do CI, "Quem roda o quê").
