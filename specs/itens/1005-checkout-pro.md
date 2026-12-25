# 1005 — Pagamento na página do Mercado Pago (Checkout Pro): sai todo dado de cartão e o estorno do ctcore

Origem: issue #1005 (decisão do dono de 19/12/2026). Branch: `item/1005-checkout-pro`.

Tempos: especificar 4 · construir 238 (2)

<!-- Fase 2: especificação. Escrita por `especificar`, que grava só as seções 1 a 6. -->

## 1. Objetivo

Todo pagamento online (mensalidade no portal, fatura da assinatura e primeira fatura do cadastro) passa a acontecer na página do Mercado Pago. O ctcore cria a cobrança, redireciona, confirma pelo servidor e mostra o resultado; nenhum dado de cartão é digitado, recebido ou guardado. Feito no simulador, sem chave real.

Fora do escopo: contas de recebimento da organização (#1006), conexão real (#183 a #186), renovação automática pelo produto Assinaturas, tela nova no painel da plataforma, apagar dados na assinatura encerrada.

## 2. Requisitos

Porta e tentativa

- R1: "Pagar", nos três lugares, grava a tentativa antes de chamar o provedor, chama o provedor fora da transação do banco, usa o id da tentativa como chave de idempotência e referência externa e leva à página do provedor.
- R2: o link vale 15 minutos; havendo link válido para as mesmas cobranças e o mesmo valor, ele é reaproveitado; se o valor mudou, o antigo é cancelado (RN-PAG-06).
- R3: o meio é escolhido na página do provedor (Pix, crédito, débito, boleto, saldo); o interruptor da unidade desligado exclui o meio da página; sai o interruptor de débito automático e entra o meio saldo na baixa e no recibo (RN-PAG-04, RN-PAG-04a) (D4).
- R4: baixa só pela consulta ao provedor, conferindo conta, valor e referência; a volta do navegador nunca dá baixa; o mesmo aviso duas vezes não gera dois pagamentos (RN-PAG-10, RN-PAG-11).
- R5: o aviso e a conciliação de hora em hora tratam mensalidade, fatura da assinatura e primeira fatura; a tentativa sem resposta gravada é achada pela referência externa; pagar a fatura devolve o acesso na hora (RN-ASS-08).
- R6: recusa dentro da página não encerra a tentativa; o e-mail e o aviso de recusa (#885) saem uma vez, só quando o link vence sem aprovação tendo havido recusa.
- R7: o segundo pagamento aprovado da mesma dívida é duplicidade: caso da RN-PAG-19 na mensalidade; alerta no painel da plataforma na fatura da assinatura e na do cadastro (D6).

Boleto

- R8: boleto vence 3 dias úteis depois de gerado; gerar não é pagar: a dívida continua em aberto, com "Boleto gerado, aguardando confirmação", o vencimento e o caminho para abri-lo, nos três lugares; a confirmação posterior gera baixa, recibo, desbloqueio e acesso; atraso e bloqueio não param (RN-PAG-07).
- R9: quem tem boleto aberto e clica em "Pagar" é avisado para não pagar duas vezes e pode pagar por outro meio; boleto vencido sem pagamento volta ao normal, sem alerta.

Estorno e contestação

- R10: não existe estorno de pagamento online no ctcore (botão nem rota); o estorno feito no provedor é refletido: total deixa a cobrança "Estornada" e cancela o recibo; parcial mantém "Paga" com recibo novo no líquido; não gera alerta de divergência (RN-PAG-14). O estorno manual dos meios de fora continua (RN-PAG-15).
- R11: contestação vinda do provedor continua como hoje (RN-PAG-16).

Cartão e telas

- R12: saem do código e do contrato o formulário de cartão, `cardToken`, `saveCard`, `card_reference`, `renew_automatically`, "Trocar cartão", a cobrança automática, o QR Code do Pix no ctcore e o débito automático; a fatura é paga a cada ciclo e os avisos de 7 e 1 dia continuam (RN-PAG-08, RNF-09, RN-ASS-06, RN-ASS-07).
- R13: no simulador, uma página de teste do ctcore faz o papel da página do provedor, com aprovar, recusar, gerar boleto, abandonar, estornar (total e parcial) e contestar; ela não existe fora do modo simulado.
- R14: a volta mostra "Confirmando o pagamento" e depois "Pago", "Ainda não confirmado" ou "Não concluído", com "Tentar de novo" (D5).
- R15: Pix na chave com comprovante, balcão, recibo, baixa automática, duplicidade, conciliação e devolução manual continuam.
- R16: a especificação, `decisoes-canvas.md`, o OpenAPI e o MSW refletem as regras novas; telas com os quatro estados, 360 px, axe nos dois temas, textos em pt-BR.

## 3. Critérios de aceite

- CA1 (R1): dado cobranças em aberto do pagador, quando `POST /portal/payments`, então 201 com `checkoutUrl`, tentativa gravada com id igual ao enviado, e repetir o mesmo id devolve a mesma tentativa e a mesma URL.
- CA2 (R1, R5): dado que o provedor criou o link e a gravação da resposta não aconteceu (e houve pagamento), quando roda a conciliação de hora em hora, então há uma única baixa; repetir o "Pagar" com o mesmo id não cria segunda cobrança no provedor.
- CA3 (R2): dado link com menos de 15 minutos, quando se clica em "Pagar" nas mesmas cobranças com o mesmo valor, então volta a mesma tentativa; depois de 15 minutos, nasce outra; se o valor mudou, a antiga fica `CANCELED` e nasce outra.
- CA4 (R3): dado unidade com boleto desligado, quando o link nasce, então o provedor recebe a lista de meios sem boleto e com saldo; pagamento com saldo dá baixa e o recibo diz "Saldo do Mercado Pago"; a configuração não tem débito automático.
- CA5 (R4): dado tentativa sem pagamento no provedor, quando a volta chega com endereço de sucesso forjado, então a situação é "em confirmação" e nada é baixado.
- CA6 (R4): dado pagamento aprovado, quando o aviso chega duas vezes, então há um pagamento; aviso de id desconhecido responde 200 e nada grava; valor diferente do da tentativa não dá baixa e abre o caso.
- CA7 (R5): dado fatura da assinatura atrasada em somente leitura, quando ela é paga por Pix e chega o aviso, então a fatura fica paga e o acesso volta sem rodar a tarefa diária.
- CA8 (R5): dado cadastro pendente, quando o pagamento é aprovado e chega o aviso, então a organização nasce; pela conciliação, o mesmo sem aviso.
- CA9 (R6): dado recusa na página seguida de aprovação no mesmo link, então há baixa e nenhum e-mail de recusa; dado recusa e link vencido, então um e-mail e um aviso de recusa, uma vez, e a tentativa fica `REFUSED`; link vencido sem tentativa de pagar fica `EXPIRED`, sem e-mail.
- CA10 (R7): dado cobrança já paga, quando chega segundo pagamento aprovado (mesmo link ou outro), então abre um caso de duplicidade; na fatura da assinatura e na do cadastro, o alerta aparece no painel da plataforma e some quando o provedor devolve.
- CA11 (R8): dado boleto gerado (nos três lugares), então a dívida segue em aberto, sem recibo, e a tela mostra o aviso, o vencimento (3 dias úteis) e o link; confirmado dias depois, há baixa, recibo, desbloqueio (mensalidade) e acesso (assinatura e cadastro).
- CA12 (R8, R9): dado boleto vencido sem pagamento, então o aviso some, sem alerta nem e-mail de recusa; dado boleto aberto, "Pagar" avisa antes de ir; pago outro meio e depois o boleto, há duplicidade.
- CA13 (R8): dado cadastro com boleto pendente no 7º dia, quando roda a tarefa diária, então o cadastro não é apagado enquanto o boleto não vencer (D9).
- CA14 (R10): dado pagamento online, então `actions.refund` é falso e `POST /charges/{id}/refunds` responde 409; dado pagamento de balcão, o estorno segue como hoje.
- CA15 (R10): dado estorno total no provedor, então a cobrança fica "Estornada" e o recibo cancelado; parcial (inclusive em tentativa com duas cobranças), "Paga" com recibo de sufixo no líquido; o aviso repetido não estorna de novo; não há alerta de divergência.
- CA16 (R11): dado contestação aberta, então alerta e cobrança segue paga; decidida para quem pagou, a cobrança volta a "Em aberto".
- CA17 (R12): busca em `backend/src/main/java`, `frontend/src` e `docs/openapi.yaml` por `cardToken`, `card_reference`, `cardReference`, `saveCard`, `renewAutomatically` e campos de número, validade ou CVV não acha nada (D10); a fatura do ciclo novo nasce em aberto, sem cobrança automática.
- CA18 (R13): no simulado, as ações da página mudam o pagamento e disparam o aviso; com pagamento real ou desligado, as rotas do simulador respondem 404.
- CA19 (R14): a volta mostra "Confirmando o pagamento"; aprovado vira "Pago" com recibos; recusado, abandonado ou link cancelado, "Não concluído" com "Tentar de novo"; sem resposta em 60 s ou boleto pendente, "Ainda não confirmado".
- CA20 (R1, R4): toda rota nova ou mudada recusa outra organização, outra unidade, aluno não ligado, quem não paga e perfil sem permissão (404 ou 403 como hoje); o valor nunca vem do cliente; `provider_payment` de uma organização é invisível para outra.
- CA21 (R15): comprovante de Pix na chave, balcão, recibo e casos de duplicidade seguem com os ITs atuais verdes; unidade desconectada continua mostrando só a chave Pix.
- CA22 (R16): a migração roda sobre uma base com tentativas e pagamentos antigos sem perder o vínculo pagamento–tentativa; `SeedDataIT`, teste de contrato e MSW verdes; cobertura de 100% em `billing` e `payment` (CI).

## 4. Plano técnico

### Dados

Uma migração, `V<próximo livre>__checkout_pro.sql` (hoje V125; a #139 também cria migração, então conferir na construção):

- `payment_attempt`: `provider_id` vira o id do link (pode ser nulo antes da resposta), `method` pode ser nulo até a confirmação, entra `checkout_url`, `expires_at` passa a ser o fim do link, sai `pix_code` e a `payment_attempt_pix_check`, situação ganha `CANCELED`.
- Nova `provider_payment` (um pagamento do provedor; uma tentativa pode ter vários): `provider_payment_id` único, `reference` (id da tentativa), `organization_id` e `unit_id` (nulos no cadastro), `method`, `status`, `amount_cents`, `refunded_cents`, `boleto_due_on`, `boleto_url`, `duplicate`, datas. RLS forçada: `organization_id is not distinct from nullif(current_setting('app.organization_id', true), '')::uuid`. Preenchida com as tentativas antigas (`provider_id` como id do pagamento), o que mantém `payment.external_id`.
- Nova `invoice_attempt` (tentativa da fatura da assinatura; RLS por organização): id, fatura, valor, link, `expires_at`, situação.
- `signup_charge`: o id é a referência; `method` nulo permitido; `checkout_id`, `checkout_url`, `expires_at`; situação ganha `CANCELED`; `grant update` das colunas novas.
- `payment_duplicate`: unicidade passa de `(attempt_id, charge_id)` para `(provider_id, charge_id)`.
- `payment.method`, `subscription_invoice.payment_method`: aceitam `MP_BALANCE`. `payment_refund.origin`: aceita `PROVIDER`, sem motivo nem autor.
- Saem `subscription.card_reference`, `subscription.renew_automatically`, `unit_settings.online_automatic_debit_enabled` (refazer `unit_settings_online_methods_check`).
- `payment_attempt_owner(text)` dá lugar a `payment_reference_owner(uuid)` (security definer): tipo (cobrança, fatura, cadastro) e organização.
- `platform_alerts`: união com os `provider_payment` duplicados e ainda não devolvidos de fatura, com o tipo `DIVERGENCE` já existente (sem tela nova).
- Seeds: ajustar `infra/seed/28-pagamentos-online.sql` (e outros que citem coluna removida); `infra/seed/<próximo>-checkout.sql` para as tabelas novas.

### Porta e simulador

- `integration/PaymentGateway`: `createCheckout(reference, amountCents, métodos, expiresAt)` (idempotente pela referência; devolve id e URL), `cancelCheckout(id)`, `paymentsOf(reference)`, `consult(paymentId)`. `PaymentCharge` passa a ter `reference`, `method`, `refundedCents`, `boletoDueOn`, `boletoUrl`; sai `pixCode`. Saem `createCharge`, `saveCard` e `refund(id, valor, chave)` como chamada do sistema. `PaymentMethod` ganha `MP_BALANCE`.
- `SimulatedPaymentGateway`: controles do lado do provedor (pagar um link com meio e resultado, aprovar, recusar, vencer, estornar total ou parcial, contestar, decidir). URL: `/simulador/pagamento/{checkoutId}`. Boleto: 3 dias úteis contando só fim de semana (ver Suposição). `IntegrationConfig` (gateway desligado) acompanha.
- Novo `SimulatorController` (`integration/simulated` ou `payment`), criado só com o gateway simulado: `GET /api/v1/simulator/checkouts/{id}` e `POST .../actions`; cada ação chama `PaymentNotices.receive`. Sem sessão, fora do CSRF em `SecurityConfig`, `OrganizationScopeFilter`, `TwoFactorGateFilter` e `SubscriptionGuardFilter` (como o webhook).

### API e servidor

- `payment/PaymentAttempts.start`: gravar, commit, `createCheckout` fora da transação, gravar o link; reaproveitar ou cancelar o link anterior das mesmas cobranças.
- `payment/PortalPayments` e `PortalPaymentController`: `PaymentStart` vira `{id, chargeIds}`; `options` devolve `{online, unit, totalCents, charges, pendingBoleto}`; `status` devolve a situação, o resultado para a tela (`PAID`, `WAITING`, `NOT_COMPLETED`), `checkoutUrl` e os recibos.
- `payment/PaymentConfirmations`: passa a aplicar os pagamentos de uma referência (`paymentsOf`), um a um, pela transição gravada em `provider_payment`; usa o `settle`, os casos e a contestação que já existem; recusa não muda a tentativa; método da baixa é o do pagamento do provedor. Trata os três tipos (fatura e cadastro por um contrato pequeno implementado em `subscription` e `signup`, para `payment` não depender deles).
- `payment/PaymentNotices`: o aviso traz o id do pagamento; consulta, acha a referência e o dono, aplica.
- `payment/PaymentReconciliation`: de hora em hora, tentativas abertas dos últimos 7 dias, as com boleto pendente de qualquer idade, faturas e cadastros abertos; fecha o link vencido (`EXPIRED` ou `REFUSED` com o e-mail e o aviso de recusa). A da madrugada segue para as de ontem.
- `payment/Refunds`: sai a devolução no provedor; pagamento com `provider_payment` responde 409; novo caminho de reflexo do estorno do provedor (delta de `refunded_cents`; em várias cobranças, consome o líquido em ordem de vencimento) reusando `apply` com origem `PROVIDER`. `billing/ChargeActions`: `refund` falso no pagamento online.
- `subscription/InvoicePayments`: `pay(who, invoiceId, key)` cria ou reaproveita `invoice_attempt` e devolve `{attemptId, checkoutUrl}`; `markPaid` pela confirmação; segundo pagamento marca duplicado e audita; estorno ou contestação de fatura só grava (o reembolso segue no painel, RN-ASS-11). Saem `confirm` e `charge`. `SubscriptionController`: nova `GET /subscription/payments/{attemptId}`; sai `PUT /subscription/card`; lista de faturas ganha `boleto {dueOn, url}`. `SubscriptionSettings.changeCard`, `Subscriptions.Card` e a renovação em `SubscriptionDailyJob` saem.
- `signup/SignupFirstInvoice`: `PayRequest` vira `{accepted}`; resposta `{status, checkoutUrl}`; `view` devolve resultado e boleto. `SignupActivation.Paid` sem cartão. `SignupDailyJob`: cancela os links e não apaga cadastro com boleto pendente.
- `student/PortalFinance`: cobrança aberta ganha `boleto {dueOn, url}`.
- `organization/UnitSettings`, `UnitUpdate`: sai `automaticDebit`. `payment/ReceiptPdf`: rótulo de `MP_BALANCE`.
- `docs/openapi.yaml` acompanha cada rota.

### Interface

- Portal (`features/portal`): `PaymentDialog` mostra cobranças, total, quem processa e "Pagar" (sem escolha de meio), com o aviso de boleto aberto; saem `CardForm`, `CardPayment`, `PixPayment` e o que só eles usam (QR Code); novo `PaymentReturn` (confirmando, pago com `PaymentConfirmed`, ainda não confirmado, não concluído), aberto por `/portal/financeiro?pagamento=<id>`; aviso de boleto em `PortalChargeCard`; `usePortalPayment` ajustado.
- Assinatura (`features/subscription`): "Pagar" em `InvoicesTab` vai direto à página (sai `PayInvoiceDialog` com meios); retorno em `?aba=faturas&pagamento=<id>` com o mesmo `PaymentReturn`; aviso de boleto na linha; `PaymentTab` fica só com dados de cobrança e cancelamento; sai `ChangeCardDialog`.
- Cadastro (`features/signup/AcceptPaymentPage`): aceite e "Pagar"; volta por `?retorno=<resultado>`; pendente com boleto mostra vencimento e link; `useSignup` ajustado.
- Unidade › Recebimento (`UnitPaymentsTab`, `useUnitSettings`, `unitDraft`, `unitTabKit`): sai o débito automático e o texto diz que os interruptores são os meios da página.
- Cobranças (`ChargePanel`, `RefundDialog`, `receiptRows`, `types`): sem estorno em pagamento online; meio "Saldo do Mercado Pago".
- Simulador: `features/simulator/SimulatedCheckoutPage`, rota pública `/simulador/pagamento/:checkoutId` em `App.tsx` (como `/recibo/:codigo`), com os componentes base e os textos no i18n. "Abandonar" volta com `resultado=abandono`.
- Redirecionar: URL relativa pelo roteador; absoluta por um único helper em `src/lib` (conferir `noInternalAnchors.test.ts`).
- MSW: `handlers.ts`, `signup.ts`, simulador incluído; `i18n/pt-BR.json`.

### Segurança

- Só o pagador da cobrança inicia e lê a tentativa; só o Coordenador paga fatura; o cadastro continua com o limite por IP (`SignupRateLimit.PAY`).
- Os parâmetros da volta só mudam o texto exibido; nunca o estado.
- URL de retorno montada no servidor a partir da base configurada da aplicação, nunca do corpo do pedido.
- Auditoria: tentativa criada e cancelada, pagamento aprovado e recusado, estorno e contestação do provedor, duplicidade. Nada de dado de cartão, URL de boleto ou corpo do aviso em log ou auditoria.
- Rotas do simulador só existem no modo simulado; o id do link é UUID aleatório.

### Reuso

`PaymentConfirmations.settle`/`openCase`/`closeCases`, `Payments.recordConfirmed`, `Refunds.apply` e `chargeBack`, `Scope`/`OrganizationTransactions`, `ReceiptMailer.refused`, `Subscriptions.invoicePaid`, `SignupActivation`, `PaymentConfirmed`, `usePaymentStatus` (consulta a cada 5 s), `Modal` com `fullOnMobile`, estados de `components/states`.

### Riscos

- Muitos ITs usam `createCharge`/`approve` direto (`payment/*IT`, `signup/*IT`, `subscription/*IT`, `billing/ChargeRefundIT`, `student/PortalRequest*IT`): ajustar junto com a porta, nas bases de teste (`PaymentOnlineBase`, `PortalPaymentBase`, `SignupBase`).
- Corrida entre aviso, conciliação e tarefa: travar a tentativa (`for update`) antes de ler e gravar `provider_payment`.
- O simulador é em memória: reiniciar o back-end esquece links e pagamentos; o seed usa só tentativa encerrada.
- O `provider_payment` do cadastro não tem organização: a política de RLS precisa do teste de isolamento (CA20).

### Telas que este item pode mudar

Portal › Financeiro (janela Pagar, retorno, aviso de boleto); Cadastro › Aceite e pagamento; Configurações › Assinatura (Faturas e Pagamento); Configurações › Unidades › [unidade] › Recebimento; Cobranças (painel da cobrança e Estornar); Recebimentos (rótulo do meio); página do simulador (nova). A moldura não muda.

Casos visuais: `portal-pagamento`, `portal-pagamento-confirmado`, `cadastro-aceite`, `cadastro-aceite-pix` (vira boleto pendente), `configuracoes-assinatura*`, `configuracoes-unidade-pagamentos*`, `cobranca-estornar`; saem `portal-pix` e `portal-cartao-recusado`; entram os do retorno (ainda não confirmado, não concluído) e o do simulador.

## 5. Tarefas

Etapas dentro do mesmo item; cada uma termina com `lint`, `typecheck` e os testes do item verdes e um commit. O antigo pode conviver com o novo até a Etapa 5. A migração é um arquivo só, completado ao longo das etapas (não foi mesclada ainda).

Nos comandos, `IT <Classe>` é `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=<Classe> -Djacoco.skip=true`.

Etapa 1: porta, dados e mensalidade no servidor

- [x] T1: porta nova, simulador (controles do provedor, boleto, saldo) e a parte aditiva da migração, com o backfill — cobre CA22 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest=SimulatedPaymentGatewayTest` e IT `CheckoutMigrationIT` (a criar)
- [x] T2: portal no servidor (gravar antes de cobrar, reaproveitar e cancelar link, meios excluídos, aviso, conciliação, recusa no vencimento, duplicidade, boleto, `PortalFinance`), ITs antigos de `payment` ajustados e OpenAPI — cobre CA1 a CA6, CA9, CA10 (mensalidade), CA11 e CA12 (mensalidade), CA20, CA21 — prova: IT `CheckoutFlowIT,CheckoutBoletoIT` (a criar) e IT `Payment*IT,PortalPayment*IT`

Etapa 2: estorno, assinatura e cadastro no servidor

- [x] T3: reflexo do estorno e da contestação do provedor; 409 no estorno online — cobre CA14 a CA16 — prova: IT `ProviderRefundIT` (a criar), `ChargeRefundIT,PaymentDisputeIT`
- [x] T4: fatura da assinatura e primeira fatura pelo link (`invoice_attempt`, `signup_charge`, aviso, conciliação, boleto, duplicidade no painel, tarefas diárias sem cartão) e OpenAPI — cobre CA7, CA8, CA10 a CA13, CA20 — prova: IT `InvoiceCheckoutIT,SignupCheckoutIT` (a criar), `Subscription*IT,Signup*IT`

Etapa 3: simulador

- [x] T5: rotas do simulador e página de teste, com MSW — cobre CA18 — prova: IT `SimulatorIT` (a criar) e `cd frontend && npx vitest run src/features/simulator`

Etapa 4: telas

- [x] T6: portal (janela Pagar, retorno, aviso de boleto), MSW e i18n — cobre CA11, CA12, CA19 — prova: `cd frontend && npx vitest run src/features/portal src/mocks/portal-payment.msw.test.ts`
- [x] T7: assinatura e cadastro — cobre CA11, CA19 — prova: `cd frontend && npx vitest run src/features/subscription src/features/signup src/mocks/subscription.msw.test.ts src/mocks/signup.msw.test.ts`
- [x] T8: unidade sem débito automático, cobranças sem estorno online e meio saldo (servidor e front) — cobre CA4, CA14 — prova: IT `UnitSettings*IT` e `cd frontend && npx vitest run src/features/units/UnitPaymentsTab.test.tsx src/features/charges`

Etapa 5: remoção, documentos e jornada

- [x] T9: apagar o cartão e o Pix antigo (código, colunas na migração, contrato, MSW, textos), ajustar seeds — cobre CA17, CA22 — prova: busca do CA17 sem resultado; IT `SeedDataIT,CheckoutMigrationIT`; `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T10: especificação (`00`, `10`, `11`, `16`, `18`, `98` e onde mais citar cartão, QR do Pix, débito automático ou estorno online) e decisão 84 em `docs/auditoria/decisoes-canvas.md` — cobre CA22 — prova: busca por "cardToken|débito automático|Trocar cartão" em `docs/especificacao` só com texto de retirada
- [x] T11: e2e de jornada dos três pagamentos (ida e volta pelo simulador, `@critical`, dentro da moldura no portal e na assinatura), casos visuais novos e referências das telas listadas — cobre CA19 e o "Pronto quando" — prova: `cd frontend && npm run e2e:full -- pagamento assinatura cadastro-pagamento` e `npm run test:visual:docker -- --update-snapshots -g "<casos listados>" --workers=2`

## 6. Decisões

- D1: um item só, em cinco etapas (AGENTS.md, "Item é uma issue só").
- D2: cada pagamento do provedor é uma linha de `provider_payment`, separada da tentativa (o link), porque um link pode ter recusa, boleto e Pix; alternativa (uma tentativa por pagamento) não guarda o boleto aberto ao lado de outro meio.
- D3: os controles de aprovar, recusar, estornar e contestar ficam no simulador, que ganha rotas próprias só no modo simulado; a página é do front e o MSW a imita.
- D4 (muda o comportamento): o saldo da conta Mercado Pago aparece sempre na página, sem interruptor na unidade, porque a issue só mantém os interruptores existentes. Alternativa: interruptor novo.
- D5 (muda o comportamento): a volta não cria rota nova: abre na própria tela por parâmetro no endereço (`?pagamento=`, `?retorno=`), em janela de tela cheia no celular. "Não concluído" sai do registro do servidor (recusa, link cancelado ou vencido) ou do aviso de falha ou abandono no endereço, que nunca muda estado; "Ainda não confirmado" aparece depois de 60 s ou com boleto pendente.
- D6 (muda o comportamento): segundo pagamento de fatura da assinatura ou do cadastro vira alerta no painel da plataforma, com o tipo de divergência já existente, e é devolvido pela equipe no Mercado Pago; alternativa (caso com tratamento próprio e tela) fica fora, porque o dinheiro é da plataforma e a RN-PAG-19 é da unidade.
- D7 (muda o comportamento): o link é reaproveitado por qualquer pagador das mesmas cobranças (a issue não separa por conta); o recibo vai para quem criou a tentativa.
- D8 (muda o comportamento): estorno parcial de tentativa com várias cobranças é abatido em ordem de vencimento; estorno ou contestação de fatura da assinatura só fica registrado, sem mudar a fatura (o reembolso continua no painel, RN-ASS-11).
- D9 (muda o comportamento): cadastro com boleto pendente não é apagado no 7º dia; espera o boleto vencer. Alternativa: apagar e devolver o dinheiro de quem pagasse depois.
- D10: a busca do "Pronto quando" vale para o código em uso e o contrato; as migrações antigas do Flyway, que não podem ser editadas, e a migração que remove as colunas citam os nomes.
- D11 (muda o comportamento): saem também RN-PAG-09, RF-PAG-05 e RF-PAG-07 (boleto e débito automático dentro do ctcore), consequência de a issue mover o boleto para a página do provedor e acabar com o cartão guardado.
- D12: a etiqueta `módulo: configurações` entra na issue, porque o item muda a aba Recebimento da unidade.
- Suposição: o vencimento do boleto é calculado pelo provedor; o simulador pula só sábado e domingo, sem calendário de feriados. Se errada, muda só o simulador.
- Suposição: no Checkout Pro real, o aviso traz o id do pagamento, a consulta devolve a referência externa e há busca por referência. Se errada, muda o adaptador da #184 e a porta.

## Construção

Etapas 1 a 3 feitas (T1 a T5). Falta: Etapas 4 e 5 (T6 a T11). Contagem até aqui: 76 arquivos contáveis (aproximada).

- T1 — arquivos: `integration/{PaymentGateway,PaymentCharge,PaymentMethod,IntegrationConfig}.java`, `integration/simulated/SimulatedPaymentGateway.java`, `payment/ReceiptPdf.java`, `V125__checkout_pro.sql` — prova: `mvnw verify -Dtest=SimulatedPaymentGatewayTest,... -Dit.test=CheckoutMigrationIT` → passou.
- T2 — arquivos: `payment/{PaymentAttempts,PaymentConfirmations,PaymentNotices,PaymentReconciliation,PortalPayments,PortalPaymentController,Refunds}.java`, `student/PortalFinance.java`, `docs/openapi.yaml`, ITs de `payment`, `billing/ChargeRefundIT` e `student/{BlockBase,SituationBase,OverdueFlowIT,ReactivationIT}`, novos `CheckoutFlowIT` e `CheckoutBoletoIT` — prova: `-Dit.test=Payment*IT,PortalPayment*IT,Checkout*IT,ChargeRefundIT,...` → 152 testes, 8 falhas (2 do item: restrição do meio sem `MP_BALANCE` e verificação do mock; o resto, conexão JDBC esgotada e uma asserção de log), corrigidas; as classes que falharam e `SeedDataIT` passaram na nova execução, e a última (`PaymentConfirmationsIT,PaymentReconciliationIT,CheckoutFlowIT,CheckoutBoletoIT,PaymentCasesIT` mais contrato e simulador) → BUILD SUCCESS.

Testes do item: acima; `npm run lint` e `npm run typecheck` → passaram; `npx vitest run src/mocks/portal src/mocks/billing.msw.test.ts` → 58 passam, 4 falham (ver Desvios).
Desvios:
- 4 testes de contrato do MSW ficam vermelhos (`portal-payment.msw.test.ts` 3, `portal-finance.msw.test.ts` 1): o OpenAPI já é o novo e o MSW só muda na T6, junto com o portal, que hoje consome o formato antigo.
- `PaymentNotices` com o provedor desligado responde sem gravar nada (sem provedor não há como achar a referência); se a consulta do aviso falha, responde 500 sem aviso `FAILED`, que só é gravado quando a falha vem depois dela.
- O fechamento do link vencido (EXPIRED ou REFUSED) ficou em `PaymentConfirmations.apply`, então vale para o aviso e a conciliação. A conciliação da hora também olha tentativa `CANCELED` com boleto pendente.
- Recusa na página é auditada como `payment_attempt.payment_refused`.
- `provider_payment.duplicate`, `payment_reference_owner` para fatura e cadastro, `invoice_attempt`, `signup_charge` e a origem `PROVIDER` do estorno entram nas etapas 2 e seguintes, na mesma V125.
- O caminho antigo (`createCharge`, `pixCode`, `saveCard`, `refund` com chave) segue para assinatura, cadastro e estorno até a etapa 2.

### Etapa 2

- T3 — arquivos: `payment/{Refunds,PaymentConfirmations,ProviderPayments}.java`, `billing/ChargeActions.java`, `V125__checkout_pro.sql`, `ChargeRefundIT`, `PaymentConfirmationsIT`, `PaymentReconciliationIT`, novo `ProviderRefundIT` — prova: `-Dit.test=br/com/ctcore/payment/*IT,ChargeRefundIT,...` (inclui `PaymentDisputeIT`) → 322 testes, 6 falhas (3 da consulta de recibo/chave do `ProviderRefundIT`, 2 do `PlatformCouponsIT`, que ainda pagava pelo formato antigo, 1 de conexão JDBC); as classes que falharam, nova execução → 18 de 18.
- T4 — arquivos: `payment/{PaymentOwner,ProviderPayments,PaymentNotices,PaymentReconciliation,PaymentAttempts}.java`, `subscription/{InvoicePayments,SubscriptionController,SubscriptionDailyJob,SubscriptionSettings,Subscriptions}.java`, `signup/{SignupFirstInvoice,SignupActivation,SignupDailyJob}.java`, `V125`, `docs/openapi.yaml`, ITs de `subscription`, `signup` e `identity/PlatformCouponsIT`, novos `InvoiceCheckoutIT` e `SignupCheckoutIT` — prova: `-Dit.test=br/com/ctcore/subscription/*IT,br/com/ctcore/signup/*IT` → 92 testes, 1 falha (asserção do teste novo), corrigida e reprovada na execução acima; `PaymentSchemaIT` (isolamento do `provider_payment` sem organização) → 3 de 3.

Testes do item: acima; `OpenApiContractTest,ContractRoutesTest` → 7 de 7; `SimulatedPaymentGatewayTest` → 12 de 12; `npm run lint` e `npm run typecheck` → passaram; `npx vitest run src/mocks/subscription src/mocks/signup src/mocks/billing` → 21 passam, 3 falham (ver Desvios).
Desvios:
- Mais 3 testes de contrato do MSW ficam vermelhos até a T7 (`subscription.msw.test.ts` 2, `signup.msw.test.ts` 1), além dos 4 da Etapa 1: o OpenAPI já é o novo.
- Fatura e primeira fatura aceitam os cinco meios; a página decide.
- Valor pago diferente do esperado em fatura ou cadastro é marcado como duplicado (alerta no painel).
- Falha do aviso de fatura ou cadastro não grava aviso `FAILED`; o provedor repete e a conciliação cobre.
- O "hoje" do boleto de fatura e cadastro usa o fuso de Brasília (o cadastro não tem unidade).
- O cadastro fica `PENDING` também enquanto há link em aberto.
- O estorno no ctcore não chama mais o provedor (`Refunds` sem a porta).
- O caminho antigo da porta (`createCharge`, `saveCard`, `refund` com chave, `pixCode`) e as colunas de cartão saem na T9.

Pendências: o seletor `br/com/ctcore/<pacote>/*IT` foi usado para rodar os ITs dos pacotes tocados; os demais ITs do back-end ficam para o CI.

### Etapa 3

- T5 — arquivos: `payment/SimulatorController.java`, `integration/simulated/SimulatedPaymentGateway.java`, `config/SecurityConfig.java`, `identity/TwoFactorGateFilter.java`, `isolation/OrganizationScopeFilter.java`, `subscription/SubscriptionGuardFilter.java`, `docs/openapi.yaml`, `SimulatorIT`, `SimulatorControllerTest`, `features/simulator/SimulatedCheckoutPage{,.test}.tsx`, `mocks/{simulator,handlers}.ts`, `App.tsx`, `test/routePattern.test.ts`, `i18n/pt-BR.json` — prova: `mvnw verify -Dtest=SimulatorControllerTest,SimulatedPaymentGatewayTest,OpenApiContractTest,ContractRoutesTest -Dit.test=SimulatorIT` → unitários 20 de 20; o IT falhou uma vez por tempo esgotado na conexão JDBC (outras worktrees usando o Docker) e passou na repetição (1 de 1). `npx vitest run src/features/simulator src/test/{routePattern,noInternalAnchors,baseComponentClasses}.test.ts` → 15 de 15; `npm run lint` e `npm run typecheck` → passaram.

Desvios:
- A volta da página simulada: o servidor devolve `returnUrl` terminando em `resultado=` (portal e assinatura) ou `retorno=` (cadastro), e a página acrescenta `sucesso`, `falha`, `pendente` ou `abandono`. As telas das T6 e T7 leem esses valores.
- O controller fica em `payment` e existe sempre; fora do simulador responde 404 (em vez de o bean não ser criado).
- O MSW da página tem um link próprio (`demo`); ligar os links dos mocks do portal, da assinatura e do cadastro a ele fica nas T6 e T7.
- `src/mocks/msw.test.ts` está vermelho desde a Etapa 2 e não estava registrado: o MSW ainda tem `PUT /subscription/card`, que saiu do contrato (some na T7).
- A dev ganhou `V125__platform_modality_catalog.sql` (#139): ao trazer a base, `V125__checkout_pro.sql` vira o próximo número livre.

### Etapa 4

- T6 — arquivos: `lib/checkout.ts`, `features/portal/{PaymentDialog,PaymentReturn,BoletoNotice,PaymentConfirmed,PortalFinancePage,PortalChargeCard,PortalOpenCharges}.tsx`, `features/portal/{usePaymentReturn,usePortalPayment,usePortalFinance}.ts`, `mocks/{handlers,simulator}.ts`, `i18n/pt-BR.json`; saem `PixPayment`, `CardPayment` e `CardForm` — prova: `npx vitest run src/features/portal src/mocks/portal-payment.msw.test.ts` (junto com a de T7) → 38 arquivos, 393 testes passaram.
- T7 — arquivos: `features/subscription/{InvoicesTab,PaymentTab}.tsx`, `useSubscription.ts`, `features/signup/{AcceptPaymentPage.tsx,useSignup.ts}`, `mocks/{handlers,signup}.ts`; saem `ChangeCardDialog` e `PayInvoiceDialog` — prova: `npx vitest run src/features/subscription src/features/signup src/mocks/{subscription,signup}.msw.test.ts` → passou (na mesma execução da T6).
- T8 — arquivos: `organization/{UnitSettings,UnitUpdate}.java`, `features/units/{UnitPaymentsTab,unitTabKit}.tsx`, `{unitDraft,useUnitSettings}.ts`, `features/charges/{RefundDialog.tsx,receiptRows.ts,types.ts}`, contrato, MSW e textos — prova: `npx vitest run src/features/units src/features/charges src/mocks/unit-settings.msw.test.ts src/features/students/enrollment-wizard` → 433 de 433; IT `UnitSettings*IT` na execução da T9.
- T9 — arquivos: porta, simulador, `IntegrationConfig`, `PaymentCharge`, `V126__checkout_pro.sql` (renumerada: a dev usa a V125; sai `pix_code`, `card_reference`, `renew_automatically` e `online_automatic_debit_enabled`), `infra/seed/41-checkout.sql` (novo), seed 28 e testes — prova: `-Dit.test=UnitSettings*IT,SeedDataIT,CheckoutMigrationIT,Payment*IT,...` → 131 testes, 2 erros (testes que desligavam todos os meios), corrigidos, e `PaymentAttemptsIT,PortalPaymentsIT` → 16 de 16; `SimulatedPaymentGatewayTest,IntegrationWiringTest,UnitUpdateValidationTest,OpenApiContractTest,ContractRoutesTest,SimulatorControllerTest` → 47 de 47; `numeracao.sh` → passou; busca do CA17 → só a lista de sanitização de `AuditSanitizer` e os specs e2e e visual, que mudam na T11; `npm run lint` e `npm run typecheck` → passaram.

Desvios:
- Com o débito automático fora, o banco exige um dos quatro meios ligado: não dá mais para chegar a `PAYMENT_METHOD_DISABLED`. A conferência segue no código como defesa; saíram os trechos de teste que desligavam todos os meios.

- T10 — arquivos: `docs/especificacao/{00,01,10,11,13,14,15,16,18,98,99-de-para-codigos}.md`, `docs/auditoria/decisoes-canvas.md` (decisão 84) — prova: busca por "cardToken|débito automático|Trocar cartão" em `docs/especificacao` → só textos de retirada.

### Etapa 5

- T11 — arquivos: `e2e/{portal-pagamento,cadastro-pagamento,assinatura,bloqueio}.spec.ts`, `visual/{casos,telas.visual}.ts` e referências; correções achadas pelas provas: `vercel.ts` (redireciona `/simulador`), `shell.test.ts` (a página do simulador é pública, fora da regra de PageHeader), espaçamento do texto em `UnitPaymentsTab.tsx` — prova: `npm run e2e:full -- pagamento assinatura cadastro-pagamento bloqueio portal-finance` → 21 de 21 (`assinatura` repetido no fim, passou); `test:visual:docker -- --update-snapshots` das telas abaixo → passou. A conferência sem atualizar é da verificação.

Referências visuais:
- novas: `portal-pagamento-nao-confirmado`, `portal-pagamento-nao-concluido`, `simulador-pagamento`, `cadastro-aceite-boleto`;
- regeradas: `portal-pagamento`, `portal-pagamento-confirmado`, `cadastro-aceite`, `configuracoes-assinatura-pagamento`, `configuracoes-unidade-pagamentos` (e `-admin`, `-desconectado`, `-expirado`);
- removidas: `portal-pix`, `portal-cartao`, `portal-cartao-recusado`, `cadastro-aceite-pix`;
- `configuracoes-assinatura`, `configuracoes-assinatura-faturas` e `cobranca-estornar` rodaram e não mudaram.

Provas finais da construção: `npm run lint`, `npm run typecheck`, `npm run build` e `npm run test:estrutura` (970 de 970) → passaram; `npx vitest run` das pastas do item e `src/mocks` → 1335 de 1335; os ITs criados ou alterados pelo item, com `SeedDataIT` → 229 testes, 1 falha (`PlatformCouponsIT.deactivate`, ver Pendências), e a classe sozinha → 9 de 9. Arquivos contáveis: 147 no diff (sem imagens, especificação e item).

Desvios:
- A volta da página abre o Financeiro sem o aluno escolhido (o endereço de volta não leva `aluno=`): quem paga por um filho que não é o da visão padrão precisa trocar o aluno para ver a cobrança.
- Na fatura da assinatura, a volta aprovada mostra "Fatura paga" no lugar de "Pagamento Confirmado".

Pendências: `PlatformCouponsIT.deactivate` falha quando roda depois do `SeedDataIT` na mesma execução (sobram cupons do seed; a classe conta um só). É dependência de ordem entre testes; passou sozinha.

