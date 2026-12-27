# 1187 — Pagamento online: a volta e o histórico dizem o que aconteceu com o dinheiro

Origem: issue #1187 (épico #1170), achados PAG-03, PAG-08 e CTR-02. Branch: `item/1187-pagamento-online-volta`.
Tempos: especificar não registrado · construir não medido · verificar 0 · entregar 0

Plano aprovado pela coordenação em 27/12/2026, com a D5 dentro do item e o texto neutro da linha 15. **Sem migração.**
Caminhos curtos: `payment/…`, `student/…`, `plan/…` em `backend/src/main/java/br/com/ctcore/`; `portal/…`, `charges/…` em `frontend/src/features/`.

## 1. Objetivo

Quem paga vê na volta se o dinheiro quitou a cobrança, está com a academia para conferir ou foi devolvido; boleto que não quita mais deixa de ser oferecido; o estorno do provedor tem texto próprio na gestão.

**Os três achados continuam de pé.** A #1173 corrigiu a baixa, a devolução e os casos, e deixou estas telas para cá (item 1173, 4.5). A #1174 passou a avisar por e-mail que o valor mudou, sem falar do boleto. #1186 e #1192 não tocam nisto.

**Fora:** cancelar o boleto ou o link no provedor quando a cobrança muda (a porta só tem `cancelCheckout`, e não cobre boleto já gerado; #184); fatura da assinatura e primeira fatura do cadastro (mesmo componente, comportamento igual ao de hoje); casos, alertas e conciliação (#1191); aviso da D5 no Início e na gestão.

## 2. Requisitos

- **R1 (PAG-03).** A volta só diz "Confirmado" quando houve baixa e nada do pagamento está em conferência. Dinheiro sem baixa ou em dobro: "recebido, sem baixa". Dinheiro devolvido: "devolvido".
- **R2 (PAG-08).** Boleto cuja cobrança mudou de valor ou deixou de estar em aberto não tem link em nenhum lugar do portal; no lugar dele, o aviso de que não vale mais. "Tentar de novo" não reabre link com valor antigo.
- **R3 (PAG-08).** O e-mail do reajuste avisa quem tem boleto com o valor antigo.
- **R4 (CTR-02).** Estorno `PROVIDER` tem linha própria no painel, sem pessoa nem motivo.
- **R5.** Contrato e mock conhecem os três casos.
- **R6 (D5).** A cobrança em aberto com pagamento sem baixa em conferência avisa na lista e em "Pagar", sem impedir de pagar.

## 3. O que cada um vê, situação por situação

"Hoje errado" = falha no código atual. ITs em `PaymentReturnIT` (novo, estende `PortalPaymentBase`), salvo indicação. A coluna da gestão não muda, exceto onde diz "novo".

| # | Situação | Volta (aluno) | Aberto / histórico (aluno) | Recibo | Gestão | Teste |
|---|---|---|---|---|---|---|
| 1 | Aprovado, com baixa | "Pagamento Confirmado", valor, meio, data, recibos | Histórico: Paga | Vigente, e por e-mail | Paga, sino de recebimento | `CheckoutFlowIT.confirmsOnlyByTheProvider` (existe) |
| 2 | Pendente | "Confirmando"; depois de 60 s, "Ainda Não Confirmado" | Em aberto | Não há | Em aberto | `CheckoutFlowIT`, `PaymentReturn.test` (existem) |
| 3 | Boleto a vencer, cobrança igual | "Ainda Não Confirmado", vencimento e "Abrir boleto" | Em aberto, com o aviso e o link | Não há | Em aberto | `CheckoutBoletoIT.pendingThenConfirmed` (+ `outdated=false`) |
| 4 | Boleto a vencer, **valor mudou** ❌ hoje errado | "Ainda Não Confirmado" e o aviso "não vale mais", sem link | Em aberto pelo valor novo, com o aviso, sem link; o mesmo em "Pagar" | Não há | Em aberto pelo valor novo | CA5 `CheckoutBoletoIT.repriced`; CA6 `PaymentDialog.test` e `PortalFinancePage.test` |
| 5 | Boleto de duas cobranças, **uma paga por outro meio, cancelada ou renegociada** ❌ | Como a 4 | A outra segue em aberto, com o aviso, sem link | Só o do outro pagamento | Sem mudança | CA7 `CheckoutBoletoIT.siblingChanged` |
| 6 | Recusado | "Não Concluído", "Tentar de novo" | Em aberto | Não há | Sino só quando o link vence | `CheckoutFlowIT.refusedAndExpired` (existe) |
| 7 | Link ou boleto vencido | "Não Concluído" | Em aberto, sem aviso | Não há | Em aberto, sem alerta | `CheckoutBoletoIT.overdue` (+ `result`) |
| 8 | Link vivo, cobrança mudou, nada pago ❌ | "Tentar de novo" volta à lista, não ao link antigo | Situação atual | Não há | Situação atual | CA8 |
| 9 | Pago depois de **cancelada ou renegociada** ❌ | "Pagamento Recebido, Sem Baixa", valor e meio | Histórico: Cancelada / Renegociada; parcelas novas em aberto | Nenhum | Caso "sem baixa" no Início e sino | CA1 |
| 10 | Pago com o **valor antigo** (link ou boleto) ❌ | Como a 9 | Em aberto pelo valor novo, sem contar como atraso e com o aviso da D5 enquanto o caso está aberto | Nenhum | Caso "sem baixa" | CA1 |
| 11 | Duas cobranças, só uma recebeu baixa ❌ | "Recebido, Parte Sem Baixa", com o recibo da paga | Uma Paga, a outra como está | Só o da paga | Caso da outra | CA2 |
| 12 | **Pago em dobro**, por outro link ou no balcão ❌ | Na volta do segundo: "Recebido, Sem Baixa" | Paga uma vez, com o primeiro pagamento | O do primeiro | Caso de duplicidade | CA3 |
| 13 | Pago em dobro no mesmo link ❌ | "Recebido, Parte Sem Baixa", com o recibo do que quitou | Paga | O do primeiro | Caso de duplicidade | CA3 |
| 14 | Valor do provedor diferente, aprovação tardia de tentativa vencida ou recusada, ou baixa que falhou ❌ (hoje "Ainda não" ou "Não Concluído", com "Tentar de novo": paga duas vezes) | "Recebido, Sem Baixa", sem valor nem meio | Em aberto | Nenhum | Caso "sem baixa" | CA4 |
| 15 | Caso 9 a 14 fechado pela gestão | Devolvido: "Pagamento Devolvido". Crédito ou baixa à mão: segue "Recebido, Sem Baixa" se nada foi quitado por ele (o texto não promete conferência futura); "Confirmado" se foi | O que a gestão fez | O da baixa à mão, no histórico | Caso fechado | CA9 |
| 16 | **Devolvido em parte** | "Confirmado", valor pago, recibo novo com sufixo ("Nº 153-A") | Paga; o recibo é o do líquido | O original cancelado; o `-A` diz o estorno | Paga; linha nova do estorno parcial | CA10; `ProviderRefundIT` (existe) |
| 17 | **Devolvido todo** ❌ (hoje "Confirmado") | "Pagamento Devolvido", sem recibo | Histórico: Estornada | Cancelado, sai do histórico | Estornada; linha nova "feito no provedor" | CA9, CA11 |
| 18 | **Contestado**, banco decidindo ❌ (hoje "Confirmado" sem recibo) | "Confirmado", com recibo | Paga | Vigente | Alerta e sino; cobrança paga | CA10 |
| 19 | Contestação perdida ❌ (hoje "Não Concluído. Nada foi baixado") | "Pagamento Devolvido" | Volta a Em aberto | Cancelado | Em aberto; "Estorno pelo banco" | CA9; `PaymentDisputeIT` (existe) |
| 20 | Contestação ganha | Como a 1 | Paga | Vigente | Alerta resolvido | `PaymentDisputeIT` (existe) + CA10 |

## 4. Critérios de aceite (✗ falha hoje)

- **CA1 ✗** Dado link aberto e a cobrança cancelada, renegociada ou com outro valor, quando o pagamento é aprovado, então `result=UNDER_REVIEW`, `receipts=[]`, `paidAt=null`.
- **CA2 ✗** Dadas duas cobranças e uma que mudou, então `UNDER_REVIEW` com 1 recibo.
- **CA3 ✗** Dada a cobrança já paga (balcão, outro link ou o mesmo link), quando entra o segundo pagamento, então `UNDER_REVIEW`; no mesmo link, com o recibo do primeiro. A tentativa que quitou por outro link continua `PAID`.
- **CA4 ✗** Dado valor diferente, tentativa vencida ou recusada aprovada depois, ou falha na baixa, então `UNDER_REVIEW`; se a nova tentativa da baixa dá certo, `PAID`.
- **CA5 ✗** Dado boleto a vencer e valor novo, então `boleto = {dueOn, url: null, outdated: true}` em `/portal/finance`, `/options` e `/portal/payments/{id}`. Com um boleto novo válido, vem o novo.
- **CA6 ✗** O aviso de boleto que não vale não tem link e diz para não pagar; axe nos dois temas.
- **CA7 ✗** O mesmo da CA5 com a outra cobrança do boleto paga, cancelada ou renegociada. Cobrança em conferência de comprovante não muda nada.
- **CA8 ✗** Dada tentativa `CREATED` cuja cobrança mudou, então `checkoutUrl=null` e "Tentar de novo" fecha a janela.
- **CA9 ✗** Devolvido todo, contestação perdida ou casos todos devolvidos: `REFUNDED`, sem recibos. Com outro caso aberto na mesma tentativa, vale `UNDER_REVIEW`.
- **CA10 ✗** Contestado: `PAID` com recibo. Devolvido em parte: `PAID`, recibo com sufixo no botão.
- **CA11 ✗** Painel: "Estorno total de R$ 50,00 feito no provedor de pagamento em …", sem "por" nem "motivo". Gestão e banco sem mudança.
- **CA12 ✗** Reajuste que muda ou zera mensalidade com boleto a vencer: o e-mail traz a frase do boleto. Sem boleto, texto idêntico ao de hoje.
- **CA13 ✗** Na tela, "Recebido, Sem Baixa" e "Devolvido" não têm "Confirmado", "lista foi atualizada" nem "Tentar de novo"; param a consulta de 5 s e recarregam a lista uma vez.
- **CA14** Isolamento: outra organização ou aluno não ligado, 404; responsável não financeiro, 403, também em `UNDER_REVIEW` (`PaymentReturnIT.reviewIsolation`).
- **CA15 (D5)** Dada cobrança em aberto com caso "sem baixa" aberto, então `paymentUnderReview=true` em `/portal/finance` e `/portal/payments/options`, com o aviso na lista e em "Pagar", e pagar continua possível. Fechado o caso, `false`. Não chega a quem não paga nem a outra organização.

## 5. Plano técnico

### 5.1 Resultado da volta (`payment/PortalPayments.java`)

Causa: `outcome()` (`:190`) decide só pelo estado da tentativa, e `APPROVED` quer dizer "o provedor aprovou", não "houve baixa". A tentativa com valor diferente ou falha na baixa nem chega a `APPROVED`.

`Outcome` ganha `UNDER_REVIEW` e `REFUNDED`. Em `status()`, depois de `requirePayer`:
1. Recibos: a consulta de `paid` roda para `APPROVED` **e `DISPUTED`**, com `p.status = 'CONFIRMED'` a mais.
2. Casos: `select count(*), count(*) filter (where status = 'OPEN'), count(*) filter (where status = 'REFUNDED') from payment_duplicate where organization_id = :org and attempt_id = :id`.
3. Ordem, a primeira que vale:
   - caso aberto → `UNDER_REVIEW`;
   - tentativa `REFUNDED` ou `CHARGED_BACK` → `REFUNDED`;
   - há recibo → `PAID`;
   - há casos, todos devolvidos → `REFUNDED`;
   - há casos, ou tentativa `APPROVED`/`DISPUTED` sem baixa → `UNDER_REVIEW`;
   - senão, `CREATED` e as demais como hoje.

Os recibos vão na resposta também em `UNDER_REVIEW` (linhas 11 e 13); em `REFUNDED`, lista vazia. `start()` chama `status()`, então repetir o `id` responde igual.
Caso aberto vem primeiro porque é o único sinal que cobre as linhas 9 a 14 sem repetir a regra de `PaymentConfirmations`. Descartado: gravar o resultado na tentativa (migração e mais um estado para manter certo).
`attempt_id` não tem índice em `payment_duplicate` (a V127 tirou o único); a tabela só tem exceções, não vale migração.

### 5.2 Boleto que não vale (`student/PortalFinance.java`)

Causa: `BOLETO_JOIN` (`:58`) e a consulta de `PortalPayments.status` (`:121`) olham só situação e vencimento do boleto.

- `record Boleto(LocalDate dueOn, String url, boolean outdated)`, com construtor `(dueOn, url)` que põe `false`: `ProviderPayments`, `Subscriptions` e `SignupFirstInvoice` não mudam.
- `static String outdated(String attempt)`: `exists (select 1 from payment_attempt_charge x join charge o on o.organization_id = x.organization_id and o.id = x.charge_id where x.attempt_id = <attempt> and (o.amount_cents <> x.amount_cents or o.status not in ('OPEN', 'IN_REVIEW')))`. Olha **todas** as cobranças da tentativa, porque o boleto é um só.
- `BOLETO_JOIN` devolve também `outdated` e ordena por ele antes do vencimento (o válido ganha). Os três leitores (`PortalFinance.open`, `PortalPayments.pendingBoleto` e `status`) montam `url = null` quando `outdated`. `pendingBoleto` também ordena por `outdated`.
- `status()`: com `CREATED` e `outdated`, `checkoutUrl = null` (linha 8). `/portal/payments` já cria link novo e cancela o antigo.

### 5.3 E-mail do reajuste (`plan/PlanWrite.java`)

Na transação, depois de `applyRepricing`, se `changed` não está vazio: ids das cobranças de `changed` com `b.outdated` (via `BOLETO_JOIN`, unidade `u`, `:now`). `notifyRate` e `rateText` recebem o conjunto; se alguma de `mine` está nele, entra depois das linhas das mensalidades:
`mail.plan-rate-adjusted.boleto=O boleto que você gerou com o valor antigo não vale mais. Não o pague: entre no portal e use Pagar. Se já pagou, não pague de novo: a academia vai conferir.`

### 5.4 Telas

- `portal/usePortalPayment.ts`: `PendingBoleto.url: string | null`, `outdated: boolean`; `PaymentStarted.result` com os dois valores. `portal/usePaymentReturn.ts`: `PaymentOutcome` com os dois; `useReturnPhase` trata `PAID`, `UNDER_REVIEW` e `REFUNDED` como a fase final (`paid`). A consulta já para fora de `WAITING`. O 401 fica com a moldura (#1192).
- `portal/BoletoNotice.tsx`: `outdated` → `tone="warn"`, `boleto.outdated`, sem link. Cobre lista, cartão do reduzido, "Pagar" e a volta.
- `portal/PaymentConfirmed.tsx`: título e texto por `result`; valor e meio só com a tentativa `APPROVED`, `DISPUTED`, `REFUNDED` ou `CHARGED_BACK` (na linha 14 o valor recebido pode ser outro); "A lista do Financeiro foi atualizada." só em `PAID`; botão do recibo com o sufixo quando houver.
- `charges/types.ts`: `origin` com `PROVIDER`. `charges/ChargePanel.tsx:192`: terceiro caso, `providerRefundLine`.
- Textos (`pt-BR.json`):

| Chave | Texto |
|---|---|
| `portalPaymentConfirmed.review.title` | Pagamento Recebido, Sem Baixa |
| `….review.text` | A academia recebeu o pagamento, mas ele não deu baixa sozinho na cobrança. A conferência é feita por ela: fale com ela antes de pagar de novo. |
| `….reviewPart.title` | Pagamento Recebido, Parte Sem Baixa |
| `….reviewPart.text` | A academia recebeu o pagamento, mas uma parte dele não deu baixa sozinha. O que foi quitado tem recibo abaixo. A conferência do restante é feita por ela: fale com ela antes de pagar de novo. |
| `….refunded.title` | Pagamento Devolvido |
| `….refunded.text` | O valor deste pagamento foi devolvido. Confira no Financeiro se ficou alguma cobrança em aberto. |
| `portalPayment.underReview` | Já há um pagamento desta cobrança em conferência com a academia. Fale com ela antes de pagar de novo. |
| `boleto.outdated` | O boleto com vencimento em {{date}} não vale mais, porque uma cobrança dele mudou. Não o pague: use Pagar para o valor de agora. Se já pagou, não pague de novo: a academia vai conferir. |
| `charges.panel.providerRefundLine` | Estorno {{kind}} de {{amount}} feito no provedor de pagamento em {{at}} |

**Telas que este item pode mudar:** Financeiro do portal (lista, reduzido, "Pagar", volta) e painel da cobrança. Visual: ver "A gerar no PR final". As referências atuais não devem mudar.

### 5.5 Contrato e mock

- `docs/openapi.yaml`: `PaymentStarted.result` (`:11555`) com os dois valores; `PendingBoleto` (`:11536`) com `url` anulável e `outdated` obrigatório; descrições de `/portal/payments/{id}` (`:5666`), `paidAt` e `receipts`. `SubscriptionPaymentAttempt` e o cadastro ficam com três valores. `PROVIDER` já está no contrato (`:10744`).
- `mocks/handlers.ts`: `mockBoletos` guarda as cobranças e os valores do boleto e calcula `outdated`; `portalPay` confere, na aprovação, se cada cobrança ainda está aberta e com o mesmo valor (senão, `UNDER_REVIEW`, recibos só das quitadas); `REFUNDED` do simulador muda a tentativa e, na cobrança que existir em `mockCharges`, grava o estorno com origem `PROVIDER`; `chargeDetail.refunds` usa a origem guardada. `outdated: false` também na fatura (`:4517`) e em `mocks/signup.ts`.

### 5.6 Especificação (antes do código), `docs/especificacao/11-pagamentos-mercado-pago.md`

RF-PAG-04 (estados da volta), RN-PAG-07 (boleto que não vale), RN-PAG-14 (linha do estorno do provedor) e RN-PAG-19 (aviso da D5), todas com "issue 1187".

### 5.7 Quem mais usa, testes que mudam

- `BOLETO_JOIN`: só os leitores acima. `PaymentReturn` e `useReturnPhase`: também assinatura (`InvoicesTab`) e cadastro (`AcceptPaymentPage`), que nunca recebem os valores novos. `BoletoNotice`: idem, sempre `outdated=false`.
- Nenhum teste de hoje fixa o comportamento errado. Precisam de `outdated: false` nos dados: `PaymentReturn.test`, `PaymentDialog.test`, `InvoicesTab.test`, `AcceptPaymentPage.test`, os MSW de portal, assinatura e cadastro, e os `responder` de `visual/casos.ts` e e2e com boleto. Conferir ITs que comparem o boleto inteiro (`InvoiceCheckoutIT`, `SignupCheckoutIT`).

### 5.8 Cruzamentos

| Item | Arquivo | Risco |
|---|---|---|
| #1191 | `PaymentConfirmations`, `PaymentCases`, `PaymentReconciliation`, `PaymentNotices` | Não toco nesses arquivos, só leio `payment_duplicate`. A conciliação dele pode fechar caso antigo; a volta acompanha. |
| #1198 | `openapi.yaml`, `pt-BR.json`, `handlers.ts` | Trechos diferentes. A consulta de 5 s não ganha rota nem intervalo, então o `consultaAutomatica.test` dele não muda. |
| #1185 | os três acima, `visual/casos.ts` | Trechos diferentes. |
| #1188 | `messages.properties`, telas do portal | Ainda sem código; a frase entra no bloco `plan-rate-adjusted`. |
| #1189 | nenhum achado até agora | Ainda sem código; conferir ao juntar. |

### 5.9 Riscos

- Boleto pago um ou dois dias antes da mudança ainda aparece como pendente: por isso o aviso diz "se já pagou, não pague de novo".
- Entre o aviso do provedor e o commit, a volta mostra "Confirmando": nunca um estado errado.
- Leitura pura: sem trava, sem auditoria nova, sob a mesma RLS e o mesmo `requirePayer`. Nada chama o provedor.
- Dados antigos: tentativa aprovada sem baixa anterior à #922 não tem caso e aparece como "Recebido, Sem Baixa"; é a verdade.

## 6. Tarefas

- [x] **T1 (commit 1, volta e boleto):** especificação; `PortalPayments`, `PortalFinance`; `PaymentReturnIT` (CA1 a CA4, CA8 a CA10, CA14, CA15), `CheckoutBoletoIT` (CA5, CA7) (o CA14 ficou no `PaymentReturnIT`).
- [x] **T2 (commit 1):** OpenAPI, tipos, `PaymentConfirmed`, `BoletoNotice`, `usePaymentReturn`, textos, mock; `PaymentConfirmed.test`, `PaymentReturn.test` (CA13), `PaymentDialog.test` (CA6, CA15), `PortalFinancePage.test` (CA6, CA15), `portal-payment.msw.test` (os três casos); e2e em `portal-pagamento.spec.ts` (volta em conferência, dentro da moldura, 360 px, axe); caso visual.
- [x] **T3 (commit 2, reajuste e painel):** `PlanWrite`, `messages.properties`, `PlanRateNoticeIT` (CA12); `ChargePanel`, `types.ts`, `ChargePanel.test` (CA11).
- [x] **T4:** reler o diff; pela trava, `mvnw test-compile`, `npm run lint`, `npm run typecheck`; `numeracao.sh` e gitleaks. Testes: "não executado; roda no PR final".

## 7. Decisões (👁 muda o que a pessoa vê)

- **D1 👁 Um texto só para "sem baixa" e "em dobro".** Recomendo: para quem paga, a ação é a mesma (não pagar de novo, falar com a academia). Alternativa: um texto por motivo.
- **D2 👁 "Pagamento Devolvido" na devolução total e na contestação perdida.** A issue só cita o "sem baixa", mas hoje a primeira diz "Confirmado" e a segunda "Não Concluído". Recomendo incluir: é a mesma função.
- **D3 👁 O boleto deixa de valer também quando outra cobrança dele foi paga, cancelada ou renegociada**, não só quando o valor muda. Recomendo: pago, ele também abriria caso.
- **D4 👁 Frase no e-mail do reajuste, só para quem tem boleto a vencer.** Recomendo: quem guardou o PDF pode não abrir o portal. Alternativa: só o aviso na tela.
- **D5 👁 Aviso de "pagamento em conferência" na lista de abertas e em "Pagar".** Entrou na aprovação, na forma mínima: um booleano nas duas rotas, com a mesma condição que já tira a cobrança do atraso (`Charges.heldByPayment`). Só avisa. Início e gestão não mudam.
- **D6** Contestação em andamento mostra "Confirmado" com recibo, como o histórico (RN-PAG-16: segue paga até o banco decidir).
- **D7 👁 (na construção) Um texto só para antes e depois de a gestão fechar o caso.** Pedido na aprovação (linha 15): a resposta não diz se o caso foi fechado com crédito ou baixa à mão, então o texto descreve o fato e não diz que a academia "vai conferir". Por isso o título é "Pagamento Recebido, Sem Baixa", e não "Pagamento em Conferência".

## Construção

**Desvios do plano**
- O CA14 em `UNDER_REVIEW` ficou no `PaymentReturnIT`, junto do cenário, e não no `PortalPaymentRouteIT`.
- Não há `BoletoNotice.test` à parte: o componente é provado onde aparece (`PaymentDialog.test`, `PortalFinancePage.test`, `PaymentReturn.test`).
- O caso visual se chama `portal-pagamento-sem-baixa`, por causa da D7.

**Limitações aceitas**
- O aviso da D5 cobre o caso "sem baixa" (`UNMATCHED`). Cobrança reaberta por contestação perdida enquanto ainda há caso de duplicidade aberto não mostra o aviso.
- Com o pagamento online desligado, "Pagar" abre a janela do Pix na chave, que não repete o aviso; a lista, atrás dela, mostra.
- Fechado o caso com crédito ou baixa à mão, a volta não diz qual foi o destino: isso está no histórico e com a academia.
- No mock, a devolução em parte não troca o recibo da volta; no servidor, troca.

**A gerar no PR final:** referência visual nova `portal-pagamento-sem-baixa`. As outras não devem mudar.

**Não executado; roda no PR final:** todos os testes (unitários, ITs, Vitest, estrutura, e2e e visual), escritos e não rodados, por decisão do épico.
