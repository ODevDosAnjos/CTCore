# 102 — RF-PAG-06 · Pagamento confirmado e recibo

Origem: issue #102 (Sprint 11 · Pagamentos online, com as alterações de 10/12/2026), `docs/especificacao/11-pagamentos-mercado-pago.md` (RF-PAG-06, RN-PAG-05, RN-PAG-10, RN-PAG-11), `10-cobrancas.md` (RN-COB-16), `08-alunos-e-responsaveis.md` (RN-RSP-02: "o recibo vai para quem pagou"), `13-comunicacao-e-notificacoes.md` (RN-COM-11, RN-COM-13, RN-COM-14), `00-visao-geral.md` (RNF-42, RNF-57) e o canvas `PortalPagamentoOk.dc.html` e `EmailPagamento.dc.html` (só histórico). Branch: `item/102-pagamento-confirmado-recibo`.

Tempos: especificar 4 · construir 41 (3 rodadas) · verificar 68 (regressão 58) (3 rodadas) · entregar 3

Item feito em duas etapas no mesmo branch e no mesmo PR; cada etapa termina com `lint`, `typecheck` e os testes das suas tarefas verdes, com um commit.

| Etapa | Entrega | Tarefas |
| --- | --- | --- |
| 1 | Back-end: quem pagou na tentativa, recibo sem taxa, e-mail do recibo no pagamento online, situação da tentativa com data, hora e recibos | T1 a T3 |
| 2 | Front-end: tipos e MSW, passo "Pagamento confirmado" do Pix e do cartão, e2e e visual | T4 a T6 |

## 1. Objetivo

Quem paga online pelo portal (aluno adulto ou responsável financeiro) vê, ao confirmar o Pix ou o cartão, o passo "Pagamento confirmado" completo: valor, meio, data e hora, referência de cada cobrança e o recibo de cada uma para baixar; e recebe o recibo por e-mail (RF-PAG-06, RN-RSP-02). Hoje o passo só mostra o valor (D7 da #99, D8 da #100) e o pagamento online grava o recibo sem mandar e-mail. O valor é sempre o da cobrança, sem linha de taxa na tela, no e-mail e no PDF (RN-PAG-05, RN-COB-16): a linha "Taxa Repassada" sai do `ReceiptPdf`. Nada de WhatsApp, boleto ou débito automático (RNF-42, RNF-57).

Fora do escopo: o resto da taxa (tabela da #97, coluna `fee_passed_cents`, campo do pagamento e Recebimentos, Sprint 11.5; D6); e-mail único com todas as cobranças do pagamento (D2); boleto (#101) e débito automático (#103); estorno e recibo cancelado (#104); recurso liberado aos poucos e nota de versão (D7).

Telas que este item pode mudar: Portal › Financeiro › janela "Pagar" — só o passo "Pagamento confirmado", do Pix e do cartão, no desktop e na página cheia abaixo de 640 px (caso visual novo `portal-pagamento-confirmado`). O PDF do recibo e o e-mail "Pagamento confirmado" mudam de conteúdo, sem caso visual. Os casos `portal-pagamento`, `portal-pix`, `portal-cartao`, `portal-cartao-recusado`, `portal-pix-chave`, o Financeiro e o Início não mudam.

## 2. Requisitos

- R1 (RF-PAG-06): confirmado o pagamento online, a janela mostra "Pagamento confirmado" com o valor total, o meio (Pix, Cartão de crédito ou Cartão de débito), a data e a hora no fuso da unidade, a referência de cada cobrança paga e, para cada uma, o número do recibo e "Baixar recibo" (D5).
- R2 (RF-PAG-06, RN-RSP-02, D1): cada cobrança baixada por um pagamento online gera o e-mail do recibo para a conta que iniciou o pagamento, depois do commit, um por recibo (D2); falha do envio nunca desfaz o pagamento.
- R3 (RN-COB-16, RN-COM-11, D3): o e-mail "Pagamento confirmado" (online e balcão) traz o link do PDF (sem anexo), o valor, o meio, a data e a hora, a referência e o número do recibo, sem linha de taxa nem WhatsApp.
- R4 (RN-COM-14): endereço "Com problema" não recebe o recibo (mensagem `SKIPPED`), e o recibo continua no portal.
- R5 (RN-PAG-05, RN-COB-16): o PDF do recibo não tem a linha "Taxa Repassada"; continua com valor, meio, data e hora.
- R6 (RN-PAG-11): aviso ou consulta repetidos de um pagamento já aplicado não geram segundo e-mail; cobrança que já estava paga (duplicidade) não gera recibo nem e-mail.
- R7: a situação da tentativa (`GET` e `POST /api/v1/portal/payments`) traz a data e a hora do pagamento, o fuso da unidade e os recibos das cobranças baixadas por ela, só para quem paga, com as mesmas recusas de hoje (isolamento entre organizações e perfis).
- R8: o registro do pagamento online grava na auditoria que o recibo foi pedido (`receiptRequested`), e a tentativa guarda a conta que a iniciou.
- R9 (RNF-42, RNF-57): a tela e o e-mail não têm texto de WhatsApp, boleto ou débito automático.

## 3. Critérios de aceite

- CA1 (R5): dado um recibo qualquer, quando o PDF é gerado, então o texto tem "Valor:", "Meio:" e "Data e Hora:" e não tem "Taxa" (`ReceiptPdfTest`).
- CA2 (R2, R3, R8): dado um responsável financeiro que paga com cartão aprovado duas cobranças de dois filhos, quando o `POST /portal/payments` volta `APPROVED`, então existem dois `email_message` `PAYMENT_CONFIRMED` para o e-mail da conta dele, cada um com o link `/api/v1/public/receipts/{code}/pdf` do recibo da sua cobrança, o valor dela ("R$ 150,00"), o meio ("Cartão de Crédito"), a data e a hora no fuso da unidade, a referência e o número; nenhum contém "Taxa" nem "WhatsApp"; a auditoria `payment.registered` de cada um tem `receiptRequested: true`.
- CA3 (R2, R6): dado um Pix `CREATED`, quando o provedor confirma e `PaymentConfirmations.apply` roda duas vezes (aviso repetido), então sai um e-mail por cobrança, uma vez só; com a cobrança já paga por outro meio (duplicidade), nenhum recibo nem e-mail novo dela.
- CA4 (R4, R2): dado o e-mail da conta de quem pagou marcado "Com problema", quando o pagamento online é aprovado, então a mensagem fica `SKIPPED` e o pagamento e o recibo existem; dado o `EmailService` falhando, o pagamento continua gravado.
- CA5 (R3): dado o pagamento no balcão com "enviar recibo", quando registrado, então o e-mail também traz valor, meio, data e hora (o modelo é o mesmo; `ReceiptEmailIT` ajustado).
- CA6 (R1, R7): dada a tentativa `APPROVED` de duas cobranças, quando quem paga chama `GET /portal/payments/{id}`, então recebe `paidAt`, `timezone` da unidade e `receipts` com `chargeId`, `reference`, `number` e `code` de cada cobrança, na ordem da referência; dada uma tentativa `CREATED`, `REFUSED` ou `EXPIRED`, `paidAt` nulo e `receipts` vazio; na duplicidade, a cobrança que não foi baixada por ela não aparece.
- CA7 (R7): dada a tentativa de outra organização ou de aluno não ligado, quando consulta, então 404; perfil da gestão, 403; responsável não financeiro, 403, sem `receipts` em nenhuma resposta de erro (`PortalPaymentRouteIT`).
- CA8 (R7): `OpenApiContractTest` e `ContractRoutesTest` passam com `PaymentStarted` novo, e o MSW devolve o mesmo formato (`portal-payment.msw.test.ts`).
- CA9 (R1, R9): dado o passo do cartão ou do Pix com a situação `APPROVED` e dois recibos, quando aparece, então a janela mostra em `role="status"` "Pagamento confirmado", "Valor" com o total, "Meio" com o nome do meio, "Data e hora" formatada no fuso recebido, as duas referências e dois links "Baixar recibo nº N" para `portalReceiptUrl(code)`; sem recibos, o bloco dos recibos não aparece; nenhum texto com "taxa", "WhatsApp", "boleto" ou "débito automático"; o rodapé continua só com "Fechar" e `onConfirmed` é chamado uma vez.
- CA10 (R1): o e2e `@critical` "Pagamento por cartão: recusado, tentar outro cartão e aprovado" passa a conferir, no fim, o meio, a referência e o link "Baixar recibo"; o e2e do Pix aprovado confere o mesmo; ambos a 360 px, sem rolagem horizontal, axe limpo nos dois temas, dentro da moldura do portal (segue o padrão de rotas e telas).
- CA11 (R1): o caso visual novo `portal-pagamento-confirmado` (cartão aprovado, resposta fixa com `paidAt` fixo pelo `responder`) gera a referência nos dois temas e larguras do teste visual.

## 4. Plano técnico

- Dados: migração `V84__payment_attempt_payer.sql` (a criar): `alter table payment_attempt add column created_by_account_id uuid references account(id)`, nula (tentativas antigas não têm; não há produção). Comentário com o motivo (RN-RSP-02) e a reversão manual (`drop column`). RLS e permissões da tabela não mudam (coluna nova numa tabela já coberta). Seed: não muda.
- Regra (back-end, `backend/src/main/java/br/com/ctcore/payment/`):
  - `PaymentAttempts.start`: grava `created_by_account_id = actor.accountId()` no `insert`.
  - `PaymentConfirmations.settle`: chama `payments.recordConfirmed(..., send = true, ...)` (hoje `false`); o endereço é o da conta que iniciou (`select a.email from payment_attempt pa join account a on a.id = pa.created_by_account_id where pa.id = :a`); sem conta (tentativa antiga), fica o endereço que `recordConfirmed` já calcula (pagador da cobrança). Para cada recibo, acrescenta a `after` o envio `mailer.send(org, to, code)`, como a notificação: depois do commit, falha engolida (o `ReceiptMailer` já devolve `FAILED`). O construtor recebe `ReceiptMailer`.
  - `ReceiptMailer.send(UUID org, String to, String code)`: lê `receipt_pdf_data(:code)` (função de V41, já com referência, número, valor, meio, data e fuso) e passa ao modelo o link, a referência, o número, `ReceiptPdf.money(amount)`, o nome do meio e a data e hora no fuso da unidade. `Payments.finish` passa a chamar essa assinatura (o `reference` de `Done` deixa de ser necessário ao e-mail).
  - `ReceiptPdf`: sai a linha `{"Taxa Repassada", ...}` de `render`; o campo `feePassedCents` de `Data` fica até a Sprint 11.5 (D6). O mapa `METHODS` e o formato `WHEN` ficam acessíveis no pacote (`static String method(String)`, `static String when(OffsetDateTime, String zone)`) para o e-mail usar os mesmos textos.
  - `backend/src/main/resources/messages.properties`: `mail.payment-confirmed.body` com valor, meio e data e hora, por exemplo "Recebemos o seu pagamento de {3} por {4} em {5}, referente a {1}. O recibo nº {2} já está disponível: use o botão para baixar o PDF; o link não expira." Sem taxa e sem WhatsApp.
  - `PortalPayments`: `Started` ganha `paidAt` (`OffsetDateTime`, nulo), `timezone` (`String`, nulo) e `receipts` (`List<Receipt>`, vazia), com `record Receipt(UUID chargeId, String reference, int number, String code)`. `Started.of` devolve nulos e lista vazia. `status` lê o fuso da unidade da tentativa e, se `APPROVED`, os recibos: `payment p join receipt r ... join payment_attempt_charge pc on pc.charge_id = p.charge_id` com `p.external_id = pa.provider_id || ':' || p.charge_id`, a referência por `PortalFinance.REFERENCE`/`JOIN`, ordenados pela referência; `paidAt` é o `paid_at` desses pagamentos (o mesmo para todos). O `POST` já devolve `status(who, id)` no cartão e herda os campos.
- API: sem rota nova. `docs/openapi.yaml`, `PaymentStarted`: `paidAt` (date-time, nullable), `timezone` (string, nullable) e `receipts` (array de `{chargeId, reference, number, code}`), todos em `required`; texto: preenchidos só na tentativa aprovada; na duplicidade, só as cobranças baixadas por ela. Erros e quem chama não mudam (portão do termo, `requirePayer`).
- Interface (em `frontend/src/features/portal/`):
  - `usePortalPayment.ts`: `PaymentStarted` ganha `paidAt: string | null`, `timezone: string | null`, `receipts: { chargeId; reference; number; code }[]`.
  - `PaymentConfirmed.tsx` (a criar): o bloco do passo confirmado, usado pelo `PixPayment` e pelo `CardPayment` no lugar do `confirmedTitle`/`confirmedText` de cada um. `role="status"`; título "Pagamento confirmado"; lista de termos (`<dl>`) com "Valor" (`formatCurrency`), "Meio" (rótulos já existentes da escolha do meio na janela "Pagar"), "Data e hora" (`formatDateTime(paidAt, timezone ?? DEFAULT_TZ)` de `lib/format`), "Referência" (as referências dos recibos, uma por linha); "Recibos" com um link por recibo "Baixar recibo nº {{number}}" (`buttonVariants` como no `PortalChargeLinkDialog`, `href={portalReceiptUrl(code)}`, `target="_blank" rel="noreferrer"`), só com recibos. Sem classe de cor ou espaçamento solta em componente base (`baseComponentClasses.test.ts`); se precisar de peça nova (lista de termos), usar a que a vitrine já tem (ex.: `SummaryBox`) antes de criar.
  - `PixPayment.tsx` e `CardPayment.tsx`: na fase `confirmed`, renderizam `PaymentConfirmed` com o objeto da situação (`started` atualizado pela consulta); o total grande do topo continua; rodapé só "Fechar"; `onConfirmed` uma vez, como hoje.
  - `frontend/src/i18n/pt-BR.json`: chaves `portalPaymentConfirmed.*` (título, rótulos, "Baixar recibo nº {{number}}"); saem `portalPix.confirmedTitle/confirmedText` e `portalCardPayment.confirmedTitle/confirmedText` se ficarem sem uso. Comentários no front dizem "issue 102", sem cerquilha.
  - MSW (`frontend/src/mocks/handlers.ts`, `portalPay` e `portalAttempt`): tentativa aprovada devolve `paidAt` (relógio do MSW), `timezone` da unidade (`"America/Sao_Paulo"`) e `receipts` das cobranças (referência como em `options`, número e código simulados); as demais, nulos e lista vazia.
- Segurança: rota e permissões não mudam; os recibos só saem para quem paga todas as cobranças da tentativa (`status` já confere `requirePayer` antes de devolver), e o download continua pelo `PortalReceiptController` (CPF mascarado). O endereço do e-mail vem do cadastro da conta, nunca do cliente, e não vai a log. Sem dado pessoal novo na resposta (referência e número já aparecem no Financeiro).
- Arquivos (back-end): `backend/src/main/resources/db/migration/V84__payment_attempt_payer.sql` (a criar); `payment/PaymentAttempts.java` (`start`); `payment/PaymentConfirmations.java` (`settle`, construtor); `payment/ReceiptMailer.java` (`send`); `payment/Payments.java` (`finish`); `payment/ReceiptPdf.java` (`render`, `method`, `when`); `payment/PortalPayments.java` (`Started`, `Receipt`, `status`); `messages.properties`; `docs/openapi.yaml`.
- Arquivos (front-end, em `frontend/`): `src/features/portal/PaymentConfirmed.tsx` e `PaymentConfirmed.test.tsx` (a criar); `PixPayment.tsx`, `CardPayment.tsx`, `PixPayment.test.tsx`, `CardPayment.test.tsx`, `usePortalPayment.ts`; `src/i18n/pt-BR.json`; `src/mocks/handlers.ts`, `src/mocks/portal-payment.msw.test.ts`; `e2e/portal-pagamento.spec.ts`; `visual/casos.ts`.
- Testes (back-end, em `backend/src/test/java/br/com/ctcore/payment/`): `ReceiptPdfTest` (CA1, sai "Taxa Repassada" da lista esperada); `PaymentConfirmationsIT` (CA2 a CA4 pelo `apply`; e-mail por recibo, repetição, duplicidade, endereço com problema, `EmailService` que falha); `PortalPaymentsIT` (CA2 pelo cartão aprovado, CA6); `PortalPaymentRouteIT` (CA7); `ReceiptEmailIT` (CA5); `PaymentAttemptsIT` (conta gravada); `OpenApiContractTest`, `ContractRoutesTest` (CA8).
- Contagem: cerca de 8 arquivos de código no back-end e 7 no front-end, mais testes (só para medir).
- Reuso: `Payments.recordConfirmed` (recibo, número, auditoria, endereço do pagador), `ReceiptMailer` e o modelo `PAYMENT_CONFIRMED`, `receipt_pdf_data` (V41), `ReceiptPdf.money`, o padrão `after` do `PaymentConfirmations` (efeitos depois do commit), `PortalFinance.REFERENCE`/`JOIN`, `portalReceiptUrl`, `formatDateTime`/`formatCurrency`, `PortalChargeLinkDialog` (link de recibo), `Modal`, `Button`, `responder` e `__mswOverride` no visual e no e2e.
- Riscos: `payment` exige 100% de linhas no JaCoCo (o caminho sem conta na tentativa e o envio que falha precisam de teste); o e-mail passa a sair em toda confirmação online, inclusive nos testes antigos do aviso e da conciliação (mensagens a mais em `email_message`; testes que contam mensagens podem mudar); mudar o texto do modelo mexe nos testes que conferem o corpo do e-mail do balcão; o visual com data e hora precisa de `paidAt` fixo pelo `responder`, nunca do relógio do MSW; o e2e do Pix usa `__mswOverride` com o corpo aprovado, que precisa dos campos novos.

## 5. Tarefas

- [x] T1: migração V84 e `PaymentAttempts.start` gravando a conta que iniciou — não cobre critério sozinho: prepara o destinatário do e-mail (D1) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PaymentAttemptsIT -Djacoco.skip=true`
- [x] T2: recibo sem "Taxa Repassada"; `ReceiptMailer` com valor, meio, data e hora; `PaymentConfirmations.settle` mandando o recibo a quem pagou depois do commit — cobre CA1, CA2, CA3, CA4, CA5 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest=ReceiptPdfTest` e `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='PaymentConfirmationsIT,ReceiptEmailIT' -Djacoco.skip=true`
- [x] T3: situação da tentativa com `paidAt`, `timezone` e `receipts`, e o OpenAPI — cobre CA2, CA6, CA7, CA8 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` e `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='PortalPaymentsIT,PortalPaymentRouteIT' -Djacoco.skip=true`
- [x] T4: tipos de `usePortalPayment.ts` e MSW (`portalPay`, `portalAttempt`) com os campos novos — cobre CA8 — prova: em `frontend/`, `npx vitest run src/mocks/portal-payment.msw.test.ts` e `npm run lint && npm run typecheck`
- [x] T5: `PaymentConfirmed.tsx` no passo confirmado do `PixPayment` e do `CardPayment`, com os textos em pt-BR — cobre CA9 — prova: em `frontend/`, `npx vitest run src/features/portal/PaymentConfirmed.test.tsx src/features/portal/PixPayment.test.tsx src/features/portal/CardPayment.test.tsx src/features/portal/PaymentDialog.test.tsx src/test/baseComponentClasses.test.ts src/features/telasCanvas src/components/tokens.test.ts src/i18n` e `npm run lint && npm run typecheck`
- [x] T6: e2e do cartão e do Pix conferindo o passo confirmado, e o caso visual `portal-pagamento-confirmado` com a referência gerada só dele — cobre CA10, CA11 — prova: em `frontend/`, `npm run e2e -- e2e/portal-pagamento.spec.ts` e `npm run test:visual:docker -- --update-snapshots -g "portal-pagamento-confirmado" --workers=2`

## 6. Decisões

- D1 (muda o comportamento): "quem pagou" (RN-RSP-02) é a conta que iniciou o pagamento online, guardada na tentativa (`created_by_account_id`); o e-mail vai para o endereço dessa conta. Motivo: é exatamente quem pagou, sem deduzir pelo cadastro da cobrança. Sem conta na tentativa (criadas antes deste item), vale o pagador da cobrança, como no balcão. Alternativa descartada: usar sempre o pagador da cobrança (responsável financeiro ou o próprio aluno), que hoje coincide com quem pode pagar, mas é dedução e não o fato.
- D2 (muda o comportamento): um e-mail por recibo (um por cobrança paga), com o modelo `PAYMENT_CONFIRMED` que já existe. Motivo: cada recibo tem número e link próprios e o modelo já é esse; o canvas (histórico) mostrava um e-mail com a lista. Alternativa descartada: e-mail único com todas as cobranças, que pede modelo novo; fica como sugestão de melhoria.
- D3 (muda o comportamento): o e-mail do recibo passa a mostrar valor, meio, data e hora (pedido do "Pronto quando": o e-mail mostra o valor da cobrança); como o modelo é um só, o e-mail do balcão muda junto. O assunto continua "Pagamento confirmado".
- D4: a tela não diz "enviado por e-mail". Motivo: no Pix o e-mail sai pelo aviso do provedor e pode ficar `SKIPPED` (endereço com problema, RN-COM-14); prometer o envio seria texto falso. O recibo fica para baixar na janela e no Financeiro. Alternativa: devolver a situação do envio na resposta, que pede guardar o resultado por recibo.
- D5: data e hora são formatadas no fuso da unidade, que vem na resposta (`timezone`), como no PDF (RN-COB-16 usa a hora da unidade). Alternativa descartada: formatar no fuso padrão do front, errado para unidade fora de São Paulo.
- D6: só a linha "Taxa Repassada" sai do PDF; o campo `feePassedCents` de `ReceiptPdf.Data`, a coluna `fee_passed_cents` e o resto da taxa saem na Sprint 11.5, como a issue diz.
- D7: sem chave de recurso por organização nem nota de versão, como a #96 a #100: a Sprint 11 não é liberada aos poucos e vai à `main` inteira.
- D8: o "Voltar ao Início" do canvas não entra; o rodapé continua só com "Fechar", como os passos da #99 e da #100 (o padrão do sistema vence o canvas, RNF-60).
- Suposição: a confirmação do cartão roda os efeitos de `after` dentro da chamada do `POST` (como a notificação da #100), então o e-mail sai antes da resposta; se o envio ficar lento no adaptador real, ele passa para a fila do `EmailService` sem mudar a regra (o `EmailService` já grava a mensagem e tenta de novo).

## Construção

- T1 — arquivos: `backend/src/main/resources/db/migration/V84__payment_attempt_payer.sql` (novo), `payment/PaymentAttempts.java` (`start` grava `created_by_account_id = actor.accountId()`), `PaymentAttemptsIT` (teste novo `storesPayerAccount`: conta gravada; sistema, nula) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PaymentAttemptsIT -Djacoco.skip=true` → 7 testes, 0 falhas
- T2 — arquivos: `payment/ReceiptPdf.java` (sai a linha "Taxa Repassada"; `method(code)` e `when(paidAt, zone)` no pacote), `payment/ReceiptMailer.java` (`send(org, to, code)` lê `receipt_pdf_data` e manda link, referência, número, valor, meio e data e hora no fuso da unidade), `payment/Payments.java` (`Done` sem `reference`; `finish` usa a assinatura nova), `payment/PaymentConfirmations.java` (`ReceiptMailer` no construtor; `settle` com `send = true`, endereço da conta da tentativa com recuo ao pagador da cobrança, um envio por recibo em `after`), `messages.properties` (`mail.payment-confirmed.body` com {3} valor, {4} meio, {5} data e hora); testes: `ReceiptPdfTest` (CA1, `doesNotContain("Taxa")`), `PaymentConfirmationsIT` (3 novos: `receiptMailToWhoPaid` CA2/CA3, `receiptMailFallbackProblemAndDuplicate` CA3/CA4, `receiptMailFailureKeepsPayment` CA4), `ReceiptEmailIT` (CA5: corpo do balcão com valor, meio, data e hora; matchers do Mockito com os 6 argumentos) — prova: `./backend/mvnw -f backend/pom.xml test -Dtest=ReceiptPdfTest` → 5 testes, 0 falhas; `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='PaymentConfirmationsIT,ReceiptEmailIT' -Djacoco.skip=true` → 12 e 4 testes, 0 falhas
- T3 — arquivos: `payment/PortalPayments.java` (`Started` com `paidAt`, `timezone`, `receipts`; `record Receipt`; `status` lê, só na aprovada e depois do `requirePayer`, os recibos dos pagamentos desta tentativa por `external_id`, ordenados pela referência), `docs/openapi.yaml` (`PaymentStarted`); testes: `PortalPaymentsIT` (2 novos: `cardApprovedReceipts` CA2/CA6, `receiptsOnlyWhenSettledByTheAttempt` CA6 com Criada, Recusada, duplicidade parcial e total), `PortalPaymentRouteIT` (CA7: tentativa aprovada; nenhuma recusa traz `receipts`) — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` → 4 e 3 testes, 0 falhas; `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='PortalPaymentsIT,PortalPaymentRouteIT' -Djacoco.skip=true` → 16 e 3 testes, 0 falhas
- T4 — arquivos: `frontend/src/features/portal/usePortalPayment.ts` (tipos), `src/mocks/handlers.ts` (`PortalAttempt` e `portalPay`: aprovada com `paidAt` do relógio, fuso da unidade e recibos `RC-MOCK-`; demais nulos e lista vazia; `portalAttempt` devolve o mesmo objeto), `src/mocks/portal-payment.msw.test.ts` (formato novo e chaves do contrato na aprovada) — prova: `npx vitest run src/mocks/portal-payment.msw.test.ts` → 5 testes passaram; `npm run lint && npm run typecheck` → verdes (depois de T5, que ajustou as fixtures de teste)
- T5 — arquivos: `src/features/portal/PaymentConfirmed.tsx` e `PaymentConfirmed.test.tsx` (novos), `CardPayment.tsx` e `PixPayment.tsx` (fase confirmada usa `PaymentConfirmed` com a situação consultada ou a do envio), `src/i18n/pt-BR.json` (`portalPaymentConfirmed.*`; saem `portalPix.confirmedTitle/confirmedText` e `portalCardPayment.confirmedTitle/confirmedText`), fixtures de `CardPayment.test.tsx`, `PixPayment.test.tsx` (CA9 com data, hora e link do recibo) e `PaymentDialog.test.tsx` — prova: `npx vitest run src/features/portal/PaymentConfirmed.test.tsx src/features/portal/PixPayment.test.tsx src/features/portal/CardPayment.test.tsx src/features/portal/PaymentDialog.test.tsx src/test/baseComponentClasses.test.ts src/features/telasCanvas src/components/tokens.test.ts src/i18n` → 14 arquivos, 356 testes passaram (2 execuções seguidas); `npm run lint` e `npm run typecheck` → verdes
- T6 — arquivos: `frontend/e2e/portal-pagamento.spec.ts` (Pix e cartão aprovados conferem meio, data e hora, referência, link "Baixar Recibo Nº N", sem taxa/boleto/débito automático/WhatsApp, 360 px sem rolagem, axe nos dois temas), `frontend/visual/casos.ts` (caso `portal-pagamento-confirmado`, cartão aprovado com `paidAt` fixo pelo `responder`) — prova: `npm run e2e -- e2e/portal-pagamento.spec.ts` → 6 passaram (os `@critical` do arquivo, dentro da moldura do portal); `npm run test:visual:docker -- --update-snapshots -g "portal-pagamento-confirmado" --workers=2` → 4 passaram

Testes do item: os de cada tarefa acima, todos verdes; `npm run lint` e `npm run typecheck` verdes no fim. A regressão (`mvnw test` completo, `npm test` inteiro, build) é da verificação e não rodou aqui, como manda "Quem roda o quê".
Desvios:
- Texto do botão: "Baixar Recibo Nº {{number}}" em vez de "Baixar recibo nº {{number}}" (CA9): a chave `download` é de botão e a régua M1 (RNF-55, `src/i18n/textos.test.ts`) reprova inicial minúscula; o mesmo padrão de "Baixar Recibo" do `PortalChargeLinkDialog`. Testes, e2e e visual usam o texto da régua.
- Data e hora na tela no formato do sistema (`formatDateTime`: "08/12/2026 09h05"), como o plano pede; o PDF e o e-mail seguem "08/12/2026 às 09:00" do `ReceiptPdf`.
- `timezone` só vem preenchido junto com `paidAt` (tentativa aprovada que baixou alguma cobrança), como o texto do OpenAPI do plano; na aprovada toda em duplicidade, `paidAt` e `timezone` nulos e `receipts` vazia (coberto em `PortalPaymentsIT`).
- O corpo do e-mail sai de `email_message` depois de entregue (`body = null` em SENT); os testes conferem o texto na caixa de saída do simulador (`Outbox`), não na tabela.
- `PaymentDialog.test.tsx` "issue 100 CA7, CA8": a conferência de `onChanged` passou a `await waitFor(...)`; sem isso falhou uma vez no lote (passa sozinho, 2 de 2) porque o efeito roda depois do texto aparecer. Continua exigindo uma chamada só.
- Sem commit por etapa: a skill da construção não faz commit (o commit único é da entrega); as duas etapas ficaram prontas na pasta de trabalho.
- Contagem (só para medir): 28 arquivos contáveis (13 do back-end com testes e a migração, `docs/openapi.yaml`, 14 do front-end com testes, e2e, visual e i18n), mais 4 imagens de referência.
Referências visuais: `frontend/visual/referencias/portal-pagamento-confirmado-1440-claro.png`, `portal-pagamento-confirmado-1440-escuro.png`, `portal-pagamento-confirmado-390-claro.png`, `portal-pagamento-confirmado-390-escuro.png` (caso novo, conferido a olho: título, valor, meio, data e hora, duas referências, dois recibos e só "Fechar"). Nenhuma outra referência regerada; o container do teste visual não deixou imagem nem container novo.
Não é do item: nada.

### Correção da entrega

Causa: `teste instável` (corrida no próprio teste, exposta pelo item). CI do PR 881 (run 48615677177, estado e82b0266) vermelho em `frontend` e `backend`.
- `frontend` (`test:cov`): `PaymentDialog.test.tsx` "CA9 (issue 99): o Pix aprovado mostra Pagamento Confirmado e recarrega o Financeiro" contou `onChanged` (1 em vez de 2) logo depois de o texto aparecer; o aviso sai de um efeito (`PixPayment`, `onConfirmed`), que roda depois da renderização, mais pesada agora com o `PaymentConfirmed`. Mesma causa do desvio já registrado no teste do cartão (issue 100 CA7, CA8). Correção: deixar os efeitos rodarem (`await act(() => new Promise((r) => setTimeout(r, 50)))`, padrão do próprio arquivo) antes de contar; continua exigindo exatamente uma chamada a mais — arquivos: `frontend/src/features/portal/PaymentDialog.test.tsx` — prova: `npx vitest run src/features/portal/PaymentDialog.test.tsx` → 16 passaram, 3 execuções seguidas; `npx vitest run --coverage src/features/portal` (limites zerados só nesta chamada) → 25 arquivos, 293 testes passaram; `npm run lint` e `npm run typecheck` → verdes
- `backend` (`verify`): `EnrollmentIT` com 10 erros (`delete from account` barrado por `account_link_account_id_fkey`) — não é do item: é a #882, já corrigida na `dev` (0f23fc17) e trazida ao branch pelo merge a4094b24/c095f733; nada a mudar aqui. O CI do PR roda de novo no estado com a correção.

### Correção da rodada 2

Causa: `teste instável` (corrida no próprio teste do item).
- `PixPayment.test.tsx` "CA9: consulta a cada 5 s; ...": `onConfirmed` era contado logo depois de "Pagamento Confirmado" aparecer, mas o aviso sai de um efeito que roda depois da renderização. O `waitFor` sugerido não serve neste arquivo: o `setInterval` é falso e o efeito não muda o DOM, então o `waitFor` não confere de novo e estoura (testado: 1 falha em 5 execuções). Correção: esperar com `setTimeout` real em `act`, como o `polled` do próprio arquivo (até 50 × 20 ms), até haver a chamada; continua exigindo exatamente uma chamada antes e depois de `tick(3 * PAYMENT_POLL_MS)` — arquivos: `frontend/src/features/portal/PixPayment.test.tsx` — prova: `npx vitest run src/features/portal/PixPayment.test.tsx src/features/portal/CardPayment.test.tsx src/features/portal/PaymentDialog.test.tsx --maxWorkers=2` ×8 → 26 passaram nas 8; `npx vitest run src/features/portal` → 293 passaram; `npm run lint` e `npm run typecheck` → verdes
- `CardPayment.test.tsx` "CA8" conferido, sem mudança: o `render` e o `rerender` do Testing Library rodam dentro de `act`, que executa os efeitos antes de voltar; a contagem logo depois é determinística (8 de 8 nas execuções acima).

## Verificação

### Rodada 1 — OK — 10/12/2026, estado 1fdba470a38eba5edf8dc46280c57cbc70f19955

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `ReceiptPdfTest.adult` exige "Valor:", "Meio:", "Data e Hora:" e `doesNotContain("Taxa")`; `mvnw test` verde; diff tira a linha "Taxa Repassada" de `ReceiptPdf.render` |
| CA2 | PASSOU | `PaymentConfirmationsIT.receiptMailToWhoPaid` (dois filhos, cartão, 2 `PAYMENT_CONFIRMED` SENT para a conta do responsável apesar de outro e-mail no cadastro; corpo com link, "R$ 150,00", "Cartão de Crédito", "08/12/2026 às 09:00", referência e nº; sem "Taxa"/"WhatsApp"; auditoria `receiptRequested: true`) e `PortalPaymentsIT.cardApprovedReceipts` pelo `POST` — 12 e 16 testes, 0 falhas |
| CA3 | PASSOU | `receiptMailToWhoPaid` (segundo `apply` → DUPLICATE, continua 2 mensagens) e `receiptMailFallbackProblemAndDuplicate` (cobrança já paga sem recibo nem e-mail) |
| CA4 | PASSOU | `receiptMailFallbackProblemAndDuplicate` (endereço com problema → SKIPPED, recibo existe) e `receiptMailFailureKeepsPayment` (inserção de `email_message` falha; cobrança PAID e recibo gravado) |
| CA5 | PASSOU | `ReceiptEmailIT` (balcão: "R$ 150,00", "Dinheiro", "05/01/2026 às 10:30", referência, nº, sem taxa) — 4 testes, 0 falhas |
| CA6 | PASSOU | `PortalPaymentsIT.cardApprovedReceipts` (`paidAt`, `timezone`, `receipts` com os 4 campos; GET igual ao POST) e `receiptsOnlyWhenSettledByTheAttempt` (Criada/Recusada nulos e vazia; duplicidade parcial só a cobrança baixada; total sem data nem recibos) |
| CA7 | PASSOU | `PortalPaymentRouteIT.attemptStatusProfilesAndIsolation` com tentativa aprovada: dono 200 com 2 recibos; não financeiro e gestão 403; outra família, outra organização e inexistente 404; nenhum erro contém "receipts" — 3 testes, 0 falhas |
| CA8 | PASSOU | `OpenApiContractTest`/`ContractRoutesTest` dentro do `mvnw test` verde; `portal-payment.msw.test.ts` confere chaves de `PaymentStarted` e de `receipts.items` contra o OpenAPI (no `npm test` verde) |
| CA9 | PASSOU | `PaymentConfirmed.test.tsx` (role=status, Valor, Meio, Data e hora no fuso recebido "America/Manaus", referências, links `portalReceiptUrl`, sem taxa/WhatsApp/boleto/débito automático, sem recibos sem bloco, axe nos dois temas), `PixPayment.test.tsx` e `PaymentDialog.test.tsx` (`onConfirmed`/`onChanged` uma vez, rodapé "Fechar"). Texto do link "Baixar Recibo Nº N" pela régua M1 (desvio registrado na construção) |
| CA10 | PASSOU | `npm run e2e -- e2e/portal-pagamento.spec.ts` → 6 passaram: Pix aprovado (claro e escuro) e cartão aprovado conferem meio, data e hora, referência, link do recibo, sem textos proibidos, 360 px sem rolagem, axe nos dois temas; cartão confere a navegação "Portal" (dentro da moldura) |
| CA11 | PASSOU | `npm run test:visual:docker -- -g "portal-pagamento\|portal-pix\|portal-cartao" --workers=2` (sem `--update-snapshots`) → 24 passaram; `portal-pagamento-confirmado` 1440/390 claro/escuro passou contra a referência commitada; referência 390 claro conferida a olho |

Comandos:
- `./backend/mvnw -q -f backend/pom.xml test` → saída 0 (inclui `ReceiptPdfTest`, `OpenApiContractTest`, `ContractRoutesTest`)
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PaymentAttemptsIT,PaymentConfirmationsIT,ReceiptEmailIT,PortalPaymentsIT,PortalPaymentRouteIT -Djacoco.skip=true` → 42 testes, 0 falhas (7, 12, 3, 16, 4)
- em `frontend/`: `npm run lint && npm run typecheck && npm run build` → verdes (só o aviso de tamanho de chunk, que já existia); `npm test` → 313 arquivos, 3701 testes passaram (inclui `shell.test.ts`, `noInternalAnchors.test.ts`, `routePattern.test.ts`, `baseComponentClasses.test.ts`, `textos.test.ts`)
- `npm run e2e -- e2e/portal-pagamento.spec.ts` → 6 passaram
- `npm run test:visual:docker -- -g "portal-pagamento|portal-pix|portal-cartao" --workers=2` → 24 passaram (portal-pix-chave, portal-pagamento, portal-pix, portal-cartao, portal-cartao-recusado sem mudança; portal-pagamento-confirmado novo conferido). Nenhuma imagem nem container novo deixado pelo container do teste visual.
- Só para o CI (não rodam aqui): `mvnw verify` completo com JaCoCo, `test:cov`, `e2e` inteiro, suíte visual inteira.

Achados:
- sugestão, código, `frontend/visual/casos.ts` caso `portal-cartao-recusado` — o corpo fixo do `responder` não traz `paidAt`, `timezone` e `receipts`, agora obrigatórios em `PaymentStarted`; não muda a tela (a fase recusada não lê esses campos), mas a resposta simulada fica fora do contrato.
- sugestão, código, `backend/src/test/java/br/com/ctcore/payment/PortalPaymentsIT.java` `receiptsOnlyWhenSettledByTheAttempt` — o pagamento de balcão da duplicidade é inserido com `now()` do banco; não é comparado, mas um valor fixo deixaria o teste alinhado à regra de relógio fixo.
- sugestão, especificação — D2 (um e-mail por recibo) mantém a melhoria do e-mail único com todas as cobranças como possível item futuro.

Instáveis: nenhum.

### Rodada 2 — CORRIGIR_CODIGO — 10/12/2026, estado 4709627b3c74cea507f4d34ea2303332f0ca4ac8

Nova rodada depois da correção da entrega (CI do PR 881). Mudou desde a rodada 1 (estado 1fdba470): `PaymentDialog.test.tsx` (espera os efeitos antes de contar `onChanged`), `specs/backlog.md` (102 "feito") e o merge da `dev` com a #882 (`StaffBase.java`, arquivo do item 882), que não é do item.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA8 | PASSOU | mantido da rodada 1; reconferido: `mvnw test` saída 0 e os 5 IT do item 42 testes, 0 falhas |
| CA9 | PASSOU | `PaymentConfirmed.test.tsx` e `PaymentDialog.test.tsx` verdes; `PaymentDialog.test.tsx` sozinho 3 de 3 (16 passaram). O teste de CA9 em `PixPayment.test.tsx` é instável (abaixo), mas o critério tem outra evidência |
| CA10 | PASSOU | mantido da rodada 1 (a mudança é só em teste unitário; e2e não reexecutado nesta rodada) |
| CA11 | PASSOU | mantido da rodada 1; visual verde também no CI do PR 881 (`visual (1/2)` e `(2/2)` SUCCESS) |

Comandos:
- `./backend/mvnw -q -f backend/pom.xml test` → saída 0
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PaymentAttemptsIT,PaymentConfirmationsIT,ReceiptEmailIT,PortalPaymentsIT,PortalPaymentRouteIT -Djacoco.skip=true` → 42 testes, 0 falhas
- em `frontend/`: `npm run lint`, `npm run typecheck`, `npm run build` → verdes
- `npx vitest run src/features/portal/PaymentDialog.test.tsx --maxWorkers=2` ×3 → 16 passaram nas 3
- `npm test` → **vermelho**: 1 falha em 3701 (`PixPayment.test.tsx` "CA9: consulta a cada 5 s; ... avisa o Financeiro uma vez e para de consultar": `expected "vi.fn()" to be called 1 times, but got 0 times`)
- `npx vitest run src/features/portal/PixPayment.test.tsx --maxWorkers=2` ×3 → passou, falhou (mesma asserção), passou
- Não reexecutados por já haver achado obrigatório: `npm run e2e -- e2e/portal-pagamento.spec.ts` e o visual das telas do item (rodam na próxima rodada).

Achados:
- obrigatório, código, `frontend/src/features/portal/PixPayment.test.tsx`, teste "CA9: consulta a cada 5 s; ..." (alterado pelo item), linha `expect(onConfirmed).toHaveBeenCalledTimes(1);` logo depois de `findByText("Pagamento Confirmado")` — esperado: `npm test` verde (regressão local reduzida; AGENTS.md: item não é verificado com a regressão vermelha); observado: o aviso `onConfirmed` sai de um efeito do `PixPayment` (`useEffect` em `phase`, linha 64) que roda depois de o texto aparecer, agora com a renderização mais pesada do `PaymentConfirmed`; a contagem síncrona pega 0. É a mesma corrida já corrigida no `PaymentDialog.test.tsx` (issue 99 CA9 e issue 100 CA7/CA8) e deve derrubar o `test:cov` do CI de novo; evidência: 2 falhas em 4 execuções (1 no `npm test`, 1 em 3 do arquivo sozinho); corrigir: trocar a asserção por `await waitFor(() => expect(onConfirmed).toHaveBeenCalledTimes(1))` (ou deixar os efeitos rodarem como no `PaymentDialog.test.tsx`) antes do `tick(3 * PAYMENT_POLL_MS)`, mantendo a exigência de uma chamada só; conferir o mesmo padrão no `CardPayment.test.tsx` (asserção de `onConfirmed` depois do `rerender`).

Instáveis: `PixPayment.test.tsx` "CA9: consulta a cada 5 s; ..." — 2 falhas em 4 execuções; causa no próprio teste do item (corrida com o efeito), por isso vira achado obrigatório, e não issue técnica.

### Rodada 3 — OK — 10/12/2026, estado bef8fd02af8fd31baedff736ea07cbb005f47361

Nova rodada depois da correção da rodada 2. Mudou desde a rodada 2 (estado 4709627b): só `frontend/src/features/portal/PixPayment.test.tsx` (espera com `setTimeout` real em `act`, até 50 × 20 ms, antes de contar `onConfirmed`; o arquivo falsifica só `setInterval`, `clearInterval` e `Date`, então o `setTimeout` é real, como no `polled`) e este arquivo.

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA8 | PASSOU | mantido da rodada 1; reconferido: `mvnw test` saída 0 e os 5 IT do item 42 testes, 0 falhas |
| CA9 | PASSOU | achado obrigatório da rodada 2 corrigido: `PixPayment.test.tsx`, `CardPayment.test.tsx` e `PaymentDialog.test.tsx` juntos, `--maxWorkers=2`, ×5 → 26 passaram nas 5; `npm test` verde; a asserção continua exigindo exatamente uma chamada antes e depois de `tick(3 * PAYMENT_POLL_MS)` |
| CA10 | PASSOU | `npm run e2e -- e2e/portal-pagamento.spec.ts` → 6 passaram |
| CA11 | PASSOU | `npm run test:visual:docker -- -g "portal-pagamento\|portal-pix\|portal-cartao" --workers=2` (sem `--update-snapshots`) → 24 passaram, `portal-pagamento-confirmado` incluso |

Comandos:
- `./backend/mvnw -q -f backend/pom.xml test` → saída 0
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PaymentAttemptsIT,PaymentConfirmationsIT,ReceiptEmailIT,PortalPaymentsIT,PortalPaymentRouteIT -Djacoco.skip=true` → 42 testes, 0 falhas (7, 12, 4, 16, 3)
- em `frontend/`: `npm run lint`, `npm run typecheck`, `npm run build` → verdes; `npm test` → 313 arquivos, 3701 testes passaram
- `npx vitest run src/features/portal/PixPayment.test.tsx src/features/portal/CardPayment.test.tsx src/features/portal/PaymentDialog.test.tsx --maxWorkers=2` ×5 → 26 passaram nas 5
- `npm run e2e -- e2e/portal-pagamento.spec.ts` → 6 passaram
- `npm run test:visual:docker -- -g "portal-pagamento|portal-pix|portal-cartao" --workers=2` → 24 passaram; nenhuma imagem nem container novo deixado
- Só para o CI (não rodam aqui): `mvnw verify` completo com JaCoCo, `test:cov`, `e2e` inteiro, suíte visual inteira.

Achados:
- nenhum obrigatório; as sugestões da rodada 1 continuam valendo (corpo de `portal-cartao-recusado` sem os campos novos; `now()` em `receiptsOnlyWhenSettledByTheAttempt`; e-mail único como melhoria futura).

Instáveis: nenhum (o teste instável da rodada 2 passou 5 de 5 e no `npm test`).

## Entrega

- **O que muda:** back-end grava quem pagou na tentativa (V84, `created_by_account_id`); recibo sem "Taxa Repassada"; e-mail do recibo para quem pagou no pagamento online (um por recibo, com recuo para o pagador da cobrança); situação da tentativa aprovada traz data e hora do pagamento, fuso da unidade e recibos; front-end ganha a tela "Pagamento confirmada" no Pix e no cartão, com meio, data e hora, referência e link do recibo.
- **Verificação:** rodada 3 `OK` (estado bef8fd02), depois de duas correções: rodada 2 (CI do PR 881 vermelho: `PaymentDialog.test.tsx` e `PixPayment.test.tsx` com teste instável, e a `backend` da #882, já corrigida na `dev`); regressão local reduzida verde (`mvnw test`, `npm test`, build, e2e do spec do portal, visual dos casos do portal). A `dev` não avançou desde o último merge (`0f23fc17` já está no branch).
- **Entrega:** o PR 881 (contra `dev`) recebe este push; o CI do PR é a prova do `mvnw verify` completo, `test:cov`, e2e inteiro e suíte visual.
- **Decisões:** texto do botão "Baixar Recibo Nº {{number}}" pela régua M1 (desvio registrado na construção); data e hora na tela no formato do sistema, PDF e e-mail seguem o `ReceiptPdf`.
- **Limitações:** a suíte visual inteira, o `mvnw verify` completo com JaCoCo, o e2e inteiro e o `test:cov` ficam para o CI.
- **Issues:** nenhuma aberta nem comentada nesta entrega. Achados da verificação (sugestões de código em `portal-cartao-recusado` e `receiptsOnlyWhenSettledByTheAttempt`) ficam como sugestão opcional, sem issue.
