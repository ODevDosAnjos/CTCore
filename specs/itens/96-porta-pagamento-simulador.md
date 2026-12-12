# 96 — Porta de pagamento com o simulador: baixa, webhook e conciliação

Origem: issue #96 (Sprint 11 · Pagamentos online), `docs/especificacao/11-pagamentos-mercado-pago.md` (RN-PAG-03, 04, 10, 11, 12, 13) e `10-cobrancas.md` (RN-COB-15). Branch: `item/96-porta-de-pagamento-simulador`.

Tempos: especificar 3 · construir 18 (1 correção) · verificar 51 (regressão 43; 2 rodadas) · entregar 3

Há trabalho anterior pausado na tag `arquivo/item-96` (antes da Sprint 10.5), com a migração, a porta, a baixa, o aviso e os testes dessas partes, **sem conferência registrada**. Ele é o ponto de partida, com as correções do plano técnico; nada dele vale como pronto sem a prova da tarefa.

Um branch e um PR, em três etapas; cada uma termina com os testes das tarefas verdes e um commit no branch.

| Etapa | Entrega | Tarefas |
| --- | --- | --- |
| 1 | Migração, porta estendida, baixa sem pessoa | T1 a T3 |
| 2 | Tentativa, confirmação idempotente, duplicidade e aviso (webhook) | T4, T5 |
| 3 | Conciliação, alertas e notificação de recusa no sino | T6, T7 |

## 1. Objetivo

O servidor passa a receber pagamento online atrás da interface de provedor, contra o simulador: a tentativa de pagamento é criada no provedor, o aviso (webhook) ou a conciliação confirma, e só então a cobrança recebe a baixa, com recibo, auditoria e notificação, sem ninguém na gestão. É a base das telas da sprint (#97 a #104).

Fora do escopo: tela de Cobrança da unidade, botão "Conectar", taxas e a chave de cada meio (RN-PAG-04a, RN-PAG-05, #97); rotas e telas do portal que iniciam o pagamento (#98 a #101); recibo por e-mail (#102); débito automático (#103); estorno e contestação com efeito na cobrança (RN-PAG-14 a 16, #104); portal e avisos com a unidade desconectada (RN-PAG-17, 18); "Precisa de atenção" e painel da plataforma, que leem duplicidades e alertas; resolver a duplicidade (estornar ou crédito); acionador manual do simulador; Mercado Pago real (Sprint 23).

Telas que este item pode mudar: só o texto do tipo novo no painel do sino. Nenhuma referência visual muda (D14).

## 2. Requisitos

- R1 (RN-PAG-03, D1): o código de pagamento só fala com o provedor por `PaymentGateway`; trocar o provedor não muda regra de cobrança, baixa ou conciliação, e nenhum nome de fornecedor aparece fora de `integration/real`.
- R2 (RN-PAG-04, D3): o serviço de tentativa aceita Pix, cartão de crédito, cartão de débito e boleto e recusa outro meio; nada gera boleto sozinho.
- R3 (D3, D4): a tentativa vale para uma ou mais cobranças em aberto da mesma unidade, pela soma delas, com chave de idempotência; é recusada com cobrança não aberta, unidades misturadas, unidade sem conta conectada ou conexão de pagamento desligada.
- R4 (RN-PAG-10, D5): a baixa só acontece depois de o servidor consultar o provedor e ele responder "aprovado"; o corpo do aviso só aponta a tentativa.
- R5 (RN-PAG-10, D6): ao confirmar, cada cobrança em aberto da tentativa passa a "Paga", com pagamento, recibo sequencial da unidade e auditoria `payment.registered` de ator de sistema, na mesma transação.
- R6 (RN-PAG-11, D7): aviso ou confirmação repetidos, ou aviso e conciliação simultâneos, não geram dois pagamentos nem dois recibos.
- R7 (RN-PAG-11, RN-COB-15, D8): confirmação para cobrança já paga não cria segundo pagamento; cria um registro "Pagamento em duplicidade" em situação "aberto".
- R8 (RN-PAG-13): cada pagamento confirmado gera auditoria e a notificação `PAYMENT_RECEIVED` para a gestão da unidade.
- R9 (RN-PAG-13, D10): tentativa recusada passa a "Recusada", grava a auditoria `payment_attempt.refused` e gera a notificação `PAYMENT_REFUSED`; a cobrança continua em aberto.
- R10 (D11): tentativa expirada, estornada ou contestada no provedor só muda de situação; a cobrança não muda, e estorno ou contestação abrem alerta.
- R11 (RN-PAG-10, RN-PAG-11, D5, D9): `POST /api/v1/webhooks/payments` recebe o aviso sem sessão, grava os avisos de tentativas conhecidas com o resultado, responde 200 também para identificador desconhecido e, se o processamento falhar, responde 500, grava o aviso como falho e abre alerta.
- R12 (RN-PAG-12): a cada hora o sistema consulta as tentativas pendentes dos últimos 7 dias das unidades conectadas e aplica a mesma confirmação.
- R13 (RN-PAG-12, D12): de madrugada o sistema confere as tentativas criadas ou resolvidas no dia anterior (data da unidade).
- R14 (RN-PAG-12, D13): divergência entre o nosso registro e o provedor vira alerta (tipo, unidade, tentativa, detalhe), sem repetir alerta em aberto.
- R15 (`AGENTS.md`): rota nova no OpenAPI; o webhook não revela se a tentativa existe nem de quem é; isolamento nas duas camadas; tabelas novas com RLS, sem DELETE e sem dado de cartão.

## 3. Critérios de aceite

Nos testes, relógio fixo, fuso da unidade, unidade com `unit_settings.payment_account_reference` preenchido e simulador ligado.

- CA1 (R1): dada a porta trocada por uma implementação de teste que só responde pela interface, tentativa, confirmação e conciliação funcionam; `NoVendorNamesTest` passa.
- CA2 (R2): meio fora dos quatro (ex.: `CASH`) é recusado como entrada inválida e nada é gravado; sem chamada ao serviço com `BOLETO` não existe tentativa de boleto.
- CA3 (R3): duas cobranças abertas da mesma unidade (R$ 100,00 e R$ 80,00) geram uma tentativa "Criada" de 18000 centavos com duas ligações; repetir com a mesma chave não cria outra.
- CA4 (R3): cobrança paga, em conferência, cancelada ou renegociada, unidades misturadas, cobrança de outra organização, lista vazia ou repetida, unidade sem conta e conexão desligada são recusadas com o erro correspondente, sem gravar nem chamar o provedor.
- CA5 (R4, R5): aprovada a tentativa de Pix e chegado o aviso, cada cobrança fica "Paga", com pagamento `PIX_MP`, origem `PORTAL`, sem conta de quem lançou, `external_id` `<id do provedor>:<id da cobrança>`, recibo sequencial, e a tentativa "Aprovada".
- CA6 (R4): aviso com o provedor ainda "pendente" (qualquer que seja o corpo) não baixa nada e fica `IGNORED`.
- CA7 (R5): com 4 recibos na unidade, o novo é o 5; `payment.registered` fica na auditoria com ator `SYSTEM`, sem dado de cartão.
- CA8 (R6): o mesmo aviso duas vezes dá um pagamento e um recibo, e o segundo fica `DUPLICATE`; duas confirmações em threads simultâneas também dão um só.
- CA9 (R7): cobrança paga no balcão e depois aprovada no provedor não ganha segundo pagamento nem recibo, tem uma duplicidade "aberta" com valor e meio, e a tentativa fica "Aprovada"; numa tentativa de duas cobranças, a que estava aberta recebe a baixa normal.
- CA10 (R8): os Administradores da unidade recebem `PAYMENT_RECEIVED` com aluno e valor; falha na notificação não desfaz o pagamento.
- CA11 (R9): recusa deixa a tentativa "Recusada" e a cobrança aberta, grava `payment_attempt.refused` e notifica `PAYMENT_REFUSED`, uma vez só mesmo com aviso repetido; o sino mostra título, texto com aluno e valor, e leva a Cobranças.
- CA12 (R10, R14): expirar muda só a situação da tentativa; estornar ou contestar uma aprovada muda a situação, mantém a cobrança "Paga" e abre alerta `DIVERGENCE`; transição que não existe (ex.: aprovada que o provedor diz expirada) não altera nada, fica `IGNORED` e abre alerta.
- CA13 (R11): `POST` sem sessão e sem CSRF com id conhecido dá 200 `{}` e o aviso gravado com resultado; id desconhecido dá 200 `{}` sem gravar nada; sem corpo, sem `id` ou `id` com mais de 100 caracteres dá 400; `GET` dá 405.
- CA14 (R11): provedor lançando erro na consulta dá 500, aviso `FAILED`, alerta `WEBHOOK_FAILURE` aberto e tentativa ainda "Criada".
- CA15 (R12): tentativa aprovada sem aviso é baixada pela conciliação da hora; tentativa com mais de 7 dias, de unidade sem conta ou já resolvida não é consultada; rodar de novo não paga duas vezes; conexão desligada não consulta nada.
- CA16 (R12): erro ao consultar uma tentativa não impede as outras e vai ao log sem dado pessoal.
- CA17 (R13): a conferência da madrugada consulta a tentativa criada às 23:30 de ontem (hora da unidade) e a criada há 3 dias e aprovada ontem; não consulta a de anteontem sem mudança ontem nem a de hoje; estado igual ao do provedor não gera alerta.
- CA18 (R14): aprovada aqui e "estornada" no provedor gera um alerta `DIVERGENCE`, e rodar de novo não cria outro; valor diferente do da tentativa gera alerta e nenhuma baixa; aprovação para cobrança cancelada, em conferência ou renegociada gera alerta, sem baixa e sem duplicidade.
- CA19 (R15): um aviso só altera dados da organização dona da tentativa; chamado com sessão de outra organização ou de qualquer perfil, responde como sem sessão (200 `{}`); sem contexto de organização o runtime não lê linha de nenhuma tabela nova, e nenhuma aceita DELETE.
- CA20 (R15): o OpenAPI descreve a rota e o tipo novo (`OpenApiContractTest` e `ContractRoutesTest` passam); nenhum log, auditoria ou resposta traz token, cartão ou o corpo bruto do aviso.

## 4. Plano técnico

**Como aproveitar a tag.** `git checkout arquivo/item-96 -- <caminho>` serve para o que não mudou na `dev` desde então: `integration/` (código e os dois testes), `payment/Payments.java`, `config/SecurityConfig.java`, os arquivos novos de `payment/` (main e test). **Não** copiar `ErrorCode.java`, `messages.properties`, `openapi.yaml`, `NotificationType.java`, `BillingFixtures.java`, `specs/` nem a migração `V52`: esses se editam à mão sobre a `dev` atual.

- Dados: `backend/src/main/resources/db/migration/V81__payment_online.sql` (a criar; a última é `V80`), a partir da `V52` da tag: `payment_attempt`, `payment_attempt_charge`, `payment_notice`, `payment_duplicate`, `payment_alert`, função `payment_attempt_owner(text)` (`security definer`, devolve só a organização), RLS forçada e DELETE revogado. Mudanças sobre a tag: `payment_notice.organization_id` é `not null`, sem `UNKNOWN` no `check` e com a mesma política das outras (D9); `notification_type_check` parte da lista da `V72` (sem `HIGH_BENEFIT`) mais `PAYMENT_REFUSED`. Reversão manual no cabeçalho.
- Seed: `infra/seed/28-pagamentos-online.sql` (a criar): uma tentativa `REFUSED` com data antiga e sua ligação a uma cobrança aberta da organização 1, id por `md5`, `on conflict do nothing`.
- API: `POST /api/v1/webhooks/payments`, pública, entrada `{"id": string 1..100}` (outros campos ignorados); 200 `{}`, 400, 405, 500. Nenhuma outra rota.
- Interface: só o sino. `frontend/src/features/notifications/useNotifications.ts` (união `NotificationType`), `notificationActions.ts` (`notificationTarget`: `hrefOf("collections")`; `NOTIFICATION_LOOK`: `AlertTriangle`, `warn`), `frontend/src/i18n/pt-BR.json` (ao lado de `PAYMENT_PROOF`: "Pagamento Recusado" / "O pagamento online de {{amount}} de {{studentName}} foi recusado."), listas de tipos em `frontend/src/routes.test.ts` e `frontend/src/test/routePattern.test.ts`. MSW não muda. Em comentário no front, não escrever `#96` (escrever "issue 96").
- Segurança: o webhook é a única rota nova sem sessão. Em `SecurityConfig.filterChain`: `permitAll` e CSRF ignorado só nesse caminho. Em `isolation/OrganizationScopeFilter.doFilterInternal`: pular o escopo da sessão nesse caminho, junto da exceção de `/api/v1/auth/` (a tag não faz isso: com sessão de outra organização, `OrganizationContext.open` aninhado falha e a rota responde diferente de um id desconhecido). Assinatura do aviso é do adaptador real. Sem dado de cartão em tabela, log ou auditoria.
- Arquivos (em `backend/src/main/java/br/com/ctcore/`):
  - `integration/PaymentGateway.java` (`createCharge` com meio; `consult`), `integration/PaymentMethod.java` (a criar), `integration/simulated/SimulatedPaymentGateway.java`, `integration/IntegrationConfig.java` (`paymentGateway`, versão desligada).
  - `payment/Payments.java`: `settle` passa a chamar `recordConfirmed` (sem `AccountPrincipal`).
  - `payment/PaymentAttempts.java` (a criar, da tag): `start(org, unitId, chargeIds, method, key)`.
  - `payment/PaymentConfirmations.java` (a criar, da tag): `apply(org, providerId)`, `inOrganization`, `alert`. Correções em `within`: a transição não permitida (`FROM` não contém o estado atual) abre alerta `DIVERGENCE`; `REFUNDED` e `DISPUTED` aplicados também abrem; o ramo `Result.UNKNOWN` sai (a organização já veio da própria tentativa, `.single()`).
  - `payment/PaymentNotices.java` e `payment/PaymentWebhookController.java` (a criar, da tag): id desconhecido retorna sem gravar (D9).
  - `payment/PaymentReconciliation.java` (a criar, não existe na tag): `runHourly()` e `runNightly()` públicos, chamados por métodos `@Scheduled` + `@SchedulerLock` (hora: `fixedDelayString = "PT1H"`; madrugada: `cron = "0 0 3 * * *"`, `zone = "America/Sao_Paulo"`); laço de `active_organization_ids()` com `try/catch` por tentativa, como `billing/ChargeNoticeJob.runOnce`; só chama `PaymentConfirmations.apply`; nada se `!gateway.isEnabled()`.
  - `notification/NotificationType.java`: `PAYMENT_REFUSED(Audience.UNIT_ADMINS, false)`.
  - `api/error/ErrorCode.java` e `backend/src/main/resources/messages.properties`: `PAYMENT_ACCOUNT_NOT_CONNECTED` (422), `PAYMENT_UNAVAILABLE` (503).
  - `docs/openapi.yaml`: rota, `PaymentNoticeRequest`, os dois códigos de erro, `PAYMENT_REFUSED` em `NotificationType` (o diff da tag mostra o texto).
  - Testes em `backend/src/test/java/br/com/ctcore/payment/`: `PaymentOnlineBase`, `PaymentSchemaIT`, `PaymentAttemptsIT`, `PaymentConfirmationsIT`, `PaymentConfirmationRaceIT`, `PaymentWebhookIT`, `PaymentWebhookIsolationIT` (da tag) e `PaymentReconciliationIT` (a criar). Ajustes exigidos pelo `AGENTS.md`: a limpeza da base troca os `delete` por `truncate ... cascade` (`BillingFixtures.clean` fica como está) e nenhum teste lê "agora" sem relógio fixo.
- Reuso: gravação de recibo de `Payments`, `ReceiptCodes`, `AuditService`, `Notifications.publish`, `OrganizationTransactions`, `active_organization_ids()`, `Charges.today("u")`, `ErrorCode.CHARGE_NOT_PAYABLE`, `billing/BillingFixtures`.
- Riscos: a extração em `Payments.settle` pode mudar balcão e comprovante (`PaymentIT`, `PaymentProofsIT`, `PaymentReceiptIT`); `payment` e `isolation` exigem 100% de linhas no JaCoCo (CI), então todo ramo novo tem teste e não entra ramo defensivo inalcançável; a consulta ao provedor fica dentro da transação (aceitável no simulador, rever no adaptador real); o simulador é em memória, e depois de reiniciar a conciliação só registra erro no log para tentativas antigas.

## 5. Tarefas

- [x] T1: migração `V81__payment_online.sql`, seed `28-pagamentos-online.sql` e `PaymentSchemaIT` — cobre CA19 (banco) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='PaymentSchemaIT,SeedDataIT' -Djacoco.skip=true`
- [x] T2: porta com meio e consulta, simulador, versão desligada e os testes deles — cobre CA1 (porta) — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='SimulatedPaymentGatewayTest,IntegrationWiringTest,NoVendorNamesTest'`
- [x] T3: extrair `Payments.recordConfirmed` sem mudar balcão e comprovante — não cobre critério: preparação de T4 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='PaymentIT,PaymentProofsIT,PaymentReceiptIT' -Djacoco.skip=true`
- [x] T4: `PaymentAttempts`, `PaymentConfirmations`, `NotificationType.PAYMENT_REFUSED`, códigos de erro — cobre CA1 a CA12 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='PaymentAttemptsIT,PaymentConfirmationsIT,PaymentConfirmationRaceIT' -Djacoco.skip=true`
- [x] T5: webhook, `SecurityConfig`, `OrganizationScopeFilter`, OpenAPI — cobre CA13, CA14, CA19, CA20 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest='OpenApiContractTest,ContractRoutesTest' -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='PaymentWebhookIT,PaymentWebhookIsolationIT' -Djacoco.skip=true`
- [x] T6: `PaymentReconciliation` (hora e madrugada) — cobre CA15 a CA18 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PaymentReconciliationIT -Djacoco.skip=true`
- [x] T7: `PAYMENT_REFUSED` no sino, com caso em `NotificationPanel.test.tsx` — cobre CA11 (sino) — prova: em `frontend/`, `npx vitest run src/features/notifications src/routes.test.ts src/test/routePattern.test.ts`

## 6. Decisões

- D1: a porta continua `PaymentGateway`, com meio e consulta. Alternativa descartada: segunda interface de provedor.
- D2: "conexão da unidade simulada" é `unit_settings.payment_account_reference` preenchido, que lembretes e atrasos já usam; botão "Conectar" é da #97. Alternativa descartada: tabela de conexão agora.
- D3: o item entrega o serviço que cria a tentativa, sem rota; quem a expõe é o portal (#98 em diante), conferindo quem pode pagar. A chave por meio (RN-PAG-04a) não existe ainda: a #97 a cria e passa a conferi-la no serviço.
- D4: a chave de idempotência do provedor é o id da tentativa. Taxa repassada é da #97 (`fee_cents` = 0).
- D5 (muda o comportamento): o aviso é só um gatilho; o servidor consulta o provedor. O simulador não assina; a assinatura é da Sprint 23.
- D6: pagamento online tem origem `PORTAL`, sem conta de quem lançou, um pagamento por cobrança. Recibo por e-mail é da #102.
- D7: idempotência por estado, sob `for update` na tentativa e na cobrança; os índices `payment_one_confirmed` e `payment_external_once` são a segunda barreira.
- D8 (muda o comportamento): a duplicidade fica em `payment_duplicate`, não como segundo `payment` (o banco o impede). Só registra; mostrar e resolver ficam para "Precisa de atenção" e #104.
- D9 (muda o comportamento): aviso de identificador desconhecido responde 200 e **não** é gravado. Motivo: a rota é pública e gravar qualquer id deixaria um estranho encher o banco. A tag gravava com organização nula; sai.
- D10: recusa usa o tipo novo `PAYMENT_REFUSED`, não urgente (RN-PAG-13 pede notificação e o catálogo é fixo).
- D11 (muda o comportamento): estorno e contestação não mexem na cobrança até a #104, mas abrem alerta na hora. A tag só alertava na conferência, que já não via diferença depois de o aviso atualizar a tentativa.
- D12: a madrugada confere o que foi criado **ou resolvido** ontem, para pegar o pagamento de ontem de tentativa mais antiga. Consulta as nossas tentativas, não lista as do provedor. Horário fixo às 3h de Brasília.
- D13: o painel da plataforma ainda não existe; os alertas ficam em `payment_alert`, um aberto por tentativa e tipo.
- D14: sem notificação nova nos dados do MSW, para não mudar referência visual. Sem chave de recurso por organização (a Sprint 11 não é liberada aos poucos) e sem nota de versão: nada fica visível à academia até a #97 e a #98.
- D15 (muda o comportamento): aprovação para cobrança "Em conferência" não dá baixa; vira alerta, como cancelada e renegociada. Motivo: há um comprovante esperando decisão de uma pessoa. Alternativa descartada: baixar e resolver o comprovante automaticamente (mexe na RN-COB-13). O portal (#98) não deve oferecer pagamento de cobrança em conferência.
- D16: boleto está fora das telas da 1.0 (#101 em Atualizações), mas o serviço o aceita porque a RN-PAG-04 é desta issue.
- Suposição: o simulador responde a consulta na hora. Se o provedor real exigir consulta fora da transação, muda só `PaymentConfirmations`.

## Construção

Prova do back-end (T1 a T6), num comando só: `./backend/mvnw -f backend/pom.xml verify -Dtest='SimulatedPaymentGatewayTest,IntegrationWiringTest,NoVendorNamesTest,OpenApiContractTest,ContractRoutesTest' -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='PaymentSchemaIT,SeedDataIT,PaymentIT,PaymentProofsIT,PaymentReceiptIT,PaymentAttemptsIT,PaymentConfirmationsIT,PaymentConfirmationRaceIT,PaymentWebhookIT,PaymentWebhookIsolationIT,PaymentReconciliationIT' -Djacoco.skip=true` → saída 0.

- T1 — arquivos: `V81__payment_online.sql`, `infra/seed/28-pagamentos-online.sql`, `PaymentSchemaIT`, `PaymentOnlineBase` (relógio fixo e `truncate ... cascade`) — prova: `PaymentSchemaIT` 2/2, `SeedDataIT` 28/28
- T2 — arquivos: `integration/{PaymentGateway,PaymentMethod,IntegrationConfig}`, `simulated/SimulatedPaymentGateway` e testes (da tag) — prova: `SimulatedPaymentGatewayTest` 6/6, `IntegrationWiringTest` 16/16, `NoVendorNamesTest` 1/1
- T3 — arquivos: `payment/Payments.java` (da tag) — prova: `PaymentIT` 10/10, `PaymentProofsIT` 11/11, `PaymentReceiptIT` 6/6
- T4 — arquivos: `PaymentAttempts`, `PaymentConfirmations`, `NotificationType`, `ErrorCode`, `messages.properties` e os três ITs — prova: `PaymentAttemptsIT` 5/5, `PaymentConfirmationsIT` 8/8, `PaymentConfirmationRaceIT` 1/1
- T5 — arquivos: `PaymentNotices`, `PaymentWebhookController`, `SecurityConfig`, `OrganizationScopeFilter`, `TwoFactorGateFilter`, `docs/openapi.yaml` e os dois ITs — prova: `PaymentWebhookIT` 3/3, `PaymentWebhookIsolationIT` 2/2, `OpenApiContractTest` 4/4, `ContractRoutesTest` 3/3
- T6 — arquivos: `PaymentReconciliation`, `PaymentReconciliationIT` — prova: `PaymentReconciliationIT` 5/5
- T7 — arquivos: `useNotifications.ts`, `notificationActions.ts`, `pt-BR.json`, `NotificationPanel.test.tsx`, `routes.test.ts`, `routePattern.test.ts` — prova: em `frontend/`, `npx vitest run src/features/notifications src/routes.test.ts src/test src/mocks/payment-proofs.msw.test.ts src/i18n` → 12 arquivos, 116/116

Testes do item: os acima, todos verdes; `npm run lint` e `npm run typecheck` → saída 0.
Regressão: não roda nesta fase (é da verificação).
Referências visuais: nenhuma (D14).
Commits no branch (`AGENTS.md`, item em etapas): `73ffe53a` (etapas 1 e 2) e `6ef7c70e` (etapa 3). `specs/` fica para a entrega.
Arquivos contáveis (só para medir): 34.
Desvios:
- Etapas 1 e 2 num commit só: o código veio junto da tag e a base dos testes da etapa 1 já depende da tentativa da etapa 2; separado, o commit não compilaria.
- `identity/TwoFactorGateFilter` também libera o webhook (fora do plano): sem isso, uma sessão com duas etapas pendentes receberia 403, contra a CA19.
- A conferência da madrugada, como a da hora, só consulta unidade com conta conectada (o R13 não diz; sem conta não há o que consultar).

### Correção da rodada 1

Causa da rodada: produto.

- Cobrança com valor mudado depois da tentativa não recebe baixa e abre alerta `DIVERGENCE`; o pagamento grava o valor da ligação — arquivos: `PaymentConfirmations.java`, `PaymentConfirmationsIT.java` — prova: `repricedChargeIsNotSettled`, `PaymentConfirmationsIT` 9/9
- Meios online em português no recibo — arquivos: `ReceiptPdf.java`, `ReceiptPdfTest.java` — prova: `ReceiptPdfTest` 5/5, `PaymentReceiptIT` 6/6
- Auditoria da criação da tentativa (`payment_attempt.created`), de toda mudança de situação (`payment_attempt.<situação>`, um registro só no lugar do que havia na recusa) e da duplicidade (`payment_duplicate.detected`), com ator de sistema — arquivos: `PaymentAttempts.java`, `PaymentConfirmations.java` e os ITs — prova: `PaymentAttemptsIT` 5/5, `PaymentConfirmationsIT` 9/9

Testes do item: `mvnw verify` com `-Dtest=ReceiptPdfTest -Dit.test='PaymentAttemptsIT,PaymentConfirmationsIT,PaymentConfirmationRaceIT,PaymentWebhookIT,PaymentWebhookIsolationIT,PaymentReconciliationIT,PaymentReceiptIT' -Djacoco.skip=true` → saída 0. Front-end não mudou.
Sugestões da rodada 1: não feitas (opcionais).

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-12-08, estado ae86ea94c8ed69dcdb9f372b30a28808247bb885

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `PaymentConfirmationsIT` 8/8, `PaymentReconciliationIT` 5/5, `NoVendorNamesTest` (em `mvnw test`) |
| CA2 | PASSOU | `PaymentAttemptsIT` 5/5; `attempts.start` não tem chamador em produção |
| CA3, CA4 | PASSOU | `PaymentAttemptsIT` |
| CA5, CA6, CA7 | PASSOU | `PaymentConfirmationsIT`, `PaymentWebhookIT` 3/3 |
| CA8 | PASSOU | `PaymentConfirmationRaceIT` 1/1, `PaymentWebhookIT` |
| CA9, CA10 | PASSOU | `PaymentConfirmationsIT` |
| CA11 | PASSOU | `PaymentConfirmationsIT`; `NotificationPanel.test.tsx` (em `npm test`) |
| CA12 | PASSOU | `PaymentConfirmationsIT` |
| CA13, CA14 | PASSOU | `PaymentWebhookIT` |
| CA15, CA16, CA17, CA18 | PASSOU | `PaymentReconciliationIT`; valor e estados da cobrança em `PaymentConfirmationsIT` |
| CA19 | PASSOU | `PaymentWebhookIsolationIT` 2/2, `PaymentSchemaIT` 2/2 |
| CA20 | PASSOU | `OpenApiContractTest` e `ContractRoutesTest` (em `mvnw test`), `PaymentWebhookIT` |

Comandos:
- `./backend/mvnw -f backend/pom.xml test` → 192/192
- `mvnw verify` só com os ITs `PaymentSchemaIT, SeedDataIT, PaymentIT, PaymentProofsIT, PaymentReceiptIT, PaymentAttemptsIT, PaymentConfirmationsIT, PaymentConfirmationRaceIT, PaymentWebhookIT, PaymentWebhookIsolationIT, PaymentReconciliationIT` (`-Djacoco.skip=true`) → 81/81
- `npm run lint`, `npm run typecheck`, `npm run build` → saída 0
- `npm test -- --maxWorkers=2` → 304 arquivos, 3626/3626
- `npm run e2e:full -- sino-unidade` → 1/1
- `npm run test:visual:docker -- -g "notificacoes" --workers=2` (sem atualizar) → 12/12 (`notificacoes`, `conta-notificacoes`, `conta-aluno-notificacoes`; 1440 e 390, claro e escuro)

Achados (causa da rodada: produto):
- obrigatório, código, `backend/src/main/java/br/com/ctcore/payment/PaymentConfirmations.java`, `settle` — esperado: o pagamento registra o dinheiro que entrou (`payment_attempt_charge.amount_cents`); observado: `recordConfirmed` recebe `(Long) charge[1]`, o valor atual da cobrança, e `link.getValue()` só é usado na duplicidade; evidência: `billing/Repricing.apply` muda `amount_cents` de mensalidade `OPEN`, então tentativa de 10000, reajuste para 12000 e aprovação gravam pagamento e recibo de 12000 e marcam a cobrança paga com 10000 recebidos (conferido por leitura; nenhum teste cobre); corrigir: valor da cobrança diferente do da ligação não dá baixa e abre alerta `DIVERGENCE` (como na CA18 e como `Payments.settle` faz com `expectedCents`), com teste.
- obrigatório, código, `backend/src/main/java/br/com/ctcore/payment/ReceiptPdf.java`, mapa `METHODS` — esperado (RN-COB-16): o recibo mostra o meio em português; observado: o mapa só tem `CASH`, `PIX_KEY`, `CARD_MACHINE` e `TRANSFER`, e `getOrDefault` imprime o código cru (`PIX_MP`, `CREDIT_CARD`, `DEBIT_CARD`, `BOLETO`) nos recibos que este item passa a gerar; evidência: leitura das linhas 29 e 75; corrigir: incluir os quatro meios online (mesmos nomes de `payments.method` no `pt-BR.json`), com teste.
- obrigatório, código, `payment/PaymentAttempts.java` (`start`) e `payment/PaymentConfirmations.java` (`within`, `settle`) — esperado (`AGENTS.md` e "Pronto quando" da issue): toda ação que altera dado grava na auditoria; observado: só `payment.registered` e `payment_attempt.refused` são gravados; a criação da tentativa, a mudança para expirada, estornada ou contestada e o registro de pagamento em duplicidade alteram dado sem auditoria; evidência: únicas chamadas de `audit.record` nos arquivos novos estão em `refuse`; corrigir: auditar essas três ações (ator de sistema, sem dado de cartão), com teste.
- sugestão, código, `PaymentConfirmations.settle` — com duas ou mais cobranças, a ordem de travas (cobrança, contador de recibo, outra cobrança) pode dar deadlock com um pagamento de balcão simultâneo; travar todas as cobranças antes de gravar.
- sugestão, código, `PaymentConfirmations.refuse` — com alunos diferentes, a notificação cita um só nome (`min(s.name)`) junto do valor total.
- sugestão, código, `PaymentConfirmations.settle` — a duplicidade não notifica a gestão; garantir que o item do "Precisa de atenção" ou a #104 a mostre.
- sugestão, código, `PaymentAttemptsIT.noBoletoByItself` — o teste não roda a geração do mês nem o aviso de vencimento que o título cita.

### Rodada 2 — OK — 2026-12-08, estado f5fe6eeb8a589a5a4db4f7c4b081314090d196f1

Achados obrigatórios da rodada 1, conferidos no código e em teste:
- valor da cobrança diferente do da ligação: não há baixa, abre alerta `DIVERGENCE` e o pagamento grava o valor da ligação — resolvido (`PaymentConfirmationsIT.repricedChargeIsNotSettled`);
- meios online no recibo em português, com os nomes de `payments.method` — resolvido (`ReceiptPdfTest.onlineMethodsInPortuguese`);
- auditoria de `payment_attempt.created`, de toda mudança de situação e de `payment_duplicate.detected`, ator de sistema, sem dado de cartão — resolvido (`PaymentAttemptsIT`, `PaymentConfirmationsIT`).

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA4 | PASSOU | `PaymentAttemptsIT` 5/5, `PaymentConfirmationsIT` 9/9, `NoVendorNamesTest` (em `mvnw test`) |
| CA5 a CA12 | PASSOU | `PaymentConfirmationsIT` 9/9, `PaymentConfirmationRaceIT` 1/1, `PaymentWebhookIT` 3/3, `PaymentReceiptIT` 6/6; sino em `npm test` |
| CA13, CA14 | PASSOU | `PaymentWebhookIT` |
| CA15 a CA18 | PASSOU | `PaymentReconciliationIT` 5/5, `PaymentConfirmationsIT` |
| CA19, CA20 | PASSOU | `PaymentWebhookIsolationIT` 2/2, `PaymentSchemaIT` 2/2, `OpenApiContractTest` e `ContractRoutesTest` (em `mvnw test`) |

Comandos:
- `./backend/mvnw -f backend/pom.xml test` → 193/193
- `mvnw verify` só com os 11 ITs da rodada 1 (`-Djacoco.skip=true`) → 82/82
- `npm run lint`, `npm run typecheck`, `npm run build` → saída 0
- `npm test -- --maxWorkers=2` → 304 arquivos, 3626/3626
- `npm run e2e:full -- sino-unidade` → 1/1
- `npm run test:visual:docker -- -g "notificacoes" --workers=2` (sem atualizar) → 12/12 (`notificacoes`, `conta-notificacoes`, `conta-aluno-notificacoes`; 1440 e 390, claro e escuro)

Achados: nenhum obrigatório. As quatro sugestões da rodada 1 continuam opcionais.

## Entrega

O que muda: a porta de pagamento com o simulador (`SimulatedPaymentGateway`, atrás da porta `PaymentGateway`), a migração `V81__payment_online.sql` e a semente `infra/seed/28-pagamentos-online.sql`. Uma tentativa de pagamento online (`PaymentAttempts`) confirmada pelo webhook (`PaymentWebhookController`, `PaymentNotices`) dá baixa na cobrança de forma idempotente (`PaymentConfirmations`), com trava de corrida, duplicidade auditada, alerta `DIVERGENCE` quando a cobrança muda de valor depois da tentativa, conciliação (`PaymentReconciliation`), recibo com os meios online em português e notificação de recusa no sino.

Verificação: rodada 2, `OK`, estado `f5fe6eeb8a589a5a4db4f7c4b081314090d196f1` (CA1 a CA20 passaram). Regressão local da verificação: `mvnw test` 193/193, `mvnw verify` dos 11 ITs do item 82/82, `lint`, `typecheck`, `build` e `npm test` 3626/3626, `e2e:full -- sino-unidade` 1/1, visual `notificacoes` 12/12 sem atualizar referências.

Decisões registradas na construção: etapas 1 e 2 num commit só (código veio junto da tag); `identity/TwoFactorGateFilter` libera o webhook (fora do plano, necessário para a CA19); a conferência da madrugada consulta só unidade com conta conectada.

Limitações: sem PR antes desta entrega; o código do item está nos commits `73ffe53a` e `6ef7c70e` e na correção da rodada 1, que entra no commit desta entrega. Regressão completa (`verify` com Testcontainers, `e2e` inteiro, visual inteiro, `test:cov`) fica para o CI do PR.
