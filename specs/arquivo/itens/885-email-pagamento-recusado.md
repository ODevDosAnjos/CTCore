# 885 — RN-COM-11 · E-mail de pagamento recusado ao pagador

Origem: issue #885 (Sprint 11 · Pagamentos online), `docs/especificacao/13-comunicacao-e-notificacoes.md` (RN-COM-10, RN-COM-11, RN-COM-12, RN-COM-13, RN-COM-14), D9 de `specs/itens/100-pagamento-cartao.md`, D1 de `specs/itens/102-pagamento-confirmado-recibo.md` e o canvas `EmailPagamentoRecusado.dc.html` (só histórico). Branch: `item/885-email-pagamento-recusado`.

Tempos: especificar 6 · construir 12 · verificar 10 (regressão 7; 1 rodada) · entregar 2

## 1. Objetivo

Quem paga online pelo portal (aluno adulto ou responsável financeiro) recebe o e-mail "Pagamento não aprovado" quando o provedor recusa a tentativa, com o valor, o meio, as cobranças da tentativa e o link para pagar de novo no portal (RN-COM-11). Hoje a recusa aparece só na janela "Pagar" e na notificação da gestão (`PAYMENT_REFUSED`, #100). O e-mail sai uma vez por tentativa, pelo mesmo `PaymentConfirmations.apply` da resposta na hora, do aviso e da conciliação, e nunca leva dado do cartão.

Fora do escopo: o nome da unidade como remetente e o responder-para no e-mail de contato da unidade, que dependem do adaptador real de e-mail (#176, Sprint 22; D4); a devolução real (bounce) do provedor (#176); os demais e-mails da RN-COM-11 que ainda não existem (débito automático falhou, fora da 1.0); qualquer mudança de tela.

Telas que este item pode mudar: nenhuma. O item é só do back-end (e-mail, modelo e migração); nenhum caso visual, e2e, MSW ou OpenAPI muda.

## 2. Requisitos

- R1 (RN-COM-11): quando uma tentativa de pagamento online passa a Recusada (`CREATED` → `REFUSED`), sai o e-mail `PAYMENT_REFUSED` ao pagador, depois do commit, pela resposta na hora do cartão, pelo aviso do provedor ou pela conciliação, todos pelo `PaymentConfirmations.apply`.
- R2 (RN-COM-11, D3): sai um e-mail só por tentativa: recusa repetida (aviso ou consulta de novo, mesmo id do `POST`) não gera segundo e-mail.
- R3 (RN-RSP-02, D1): o destinatário é a conta que iniciou a tentativa (`payment_attempt.created_by_account_id`); tentativa sem conta usa o pagador da cobrança (e-mail da conta do responsável financeiro ou do aluno), como o recibo; sem endereço válido, nenhum e-mail é gravado.
- R4 (RN-COM-11, D2): o e-mail traz o valor da tentativa, o meio (Pix, Cartão de Crédito ou Cartão de Débito), a referência de cada cobrança da tentativa e o botão "Pagar de novo" com o link do Financeiro do portal; não traz número, validade, código, final nem token do cartão, nem texto de WhatsApp, boleto ou débito automático (RNF-57).
- R5 (RN-COM-12, RN-COM-13): o modelo entra no catálogo fixo do `EmailTemplate`, sem edição pela organização, e chega mesmo a quem desligou os comunicados.
- R6 (RN-COM-14): envio que falha é tentado de novo pela fila do `EmailService` (`PENDING`); endereço marcado "Com problema" não recebe (mensagem `SKIPPED`); falha do envio nunca desfaz a recusa nem muda a resposta da tentativa.
- R7 (RN-COM-10, D4): o e-mail é gravado como e-mail da organização da tentativa (`email_message.organization_id`), pelo mesmo caminho dos demais e-mails de pagamento, para o adaptador real aplicar o remetente e o responder-para.

## 3. Critérios de aceite

- CA1 (R1, R3, R4, R7): dado um responsável financeiro que inicia um cartão de débito de duas cobranças (R$ 100,00 e R$ 50,00) de dois filhos, quando o provedor recusa e `apply` roda (aviso), então existe um `email_message` `PAYMENT_REFUSED` para o e-mail da conta dele, com `organization_id` da tentativa, assunto "Pagamento não aprovado" e corpo com "R$ 150,00", "Cartão de Débito", as duas referências e o link `<base-url>/portal/financeiro` (`PaymentConfirmationsIT`).
- CA2 (R2): dada a tentativa já recusada, quando `apply` roda de novo (aviso repetido), então continua um só `PAYMENT_REFUSED` dessa tentativa (`PaymentConfirmationsIT`).
- CA3 (R1, R2): dado um cartão recusado na hora no `POST /portal/payments`, quando a resposta volta `REFUSED`, então há um `PAYMENT_REFUSED` para a conta de quem pagou; repetir o `POST` com o mesmo id não gera outro (`PortalPaymentsIT`).
- CA4 (R1): dada uma tentativa recusada no provedor sem aviso, quando a conciliação da hora roda, então há um `PAYMENT_REFUSED` para a conta que iniciou; rodar de novo não gera outro (`PaymentReconciliationIT`).
- CA5 (R4): dado um cartão recusado com o token de teste, quando o e-mail é gravado, então assunto e corpo não contêm o token, nenhum trecho de número de cartão ("4111", "0002"), "validade", "CVV", "final", "WhatsApp", "boleto" nem "débito automático" (`PortalPaymentsIT`).
- CA6 (R3): dada uma tentativa sem `created_by_account_id`, quando recusada, então o e-mail vai para o pagador da cobrança; dada uma tentativa cujo pagador não tem e-mail, nenhum `PAYMENT_REFUSED` é gravado e a tentativa fica `REFUSED` (`PaymentConfirmationsIT`).
- CA7 (R6): dado o e-mail de quem pagou marcado "Com problema", quando a tentativa é recusada, então a mensagem fica `SKIPPED` com `EMAIL_PROBLEM`; dado o `EmailService` lançando erro, quando a tentativa é recusada, então `apply` devolve `APPLIED`, a tentativa fica `REFUSED`, a notificação da gestão sai e o log não traz endereço nem texto (`PaymentConfirmationsIT`).
- CA8 (R6): dado o remetente falhando no envio, quando a tentativa é recusada, então a mensagem fica `PENDING` com `next_attempt_at` para nova tentativa (`PaymentConfirmationsIT`).
- CA9 (R5): dada a conta de quem pagou com os comunicados por e-mail desligados (`account_link.announcement_email = false`), quando a tentativa é recusada, então a mensagem não fica `SKIPPED` (`PaymentConfirmationsIT`).
- CA10 (R5): o banco aceita `PAYMENT_REFUSED` em `email_message.template` (migração aplicada nos testes acima; `EmailTemplate.PAYMENT_REFUSED` com `Kind.ALWAYS`, sem chave em `TextModels`).

## 4. Plano técnico

- Dados: migração `V86__email_payment_refused.sql` (a criar): `alter table email_message drop constraint email_message_template_check` e `add constraint` com a lista de `V50__payment_proof.sql` mais `'PAYMENT_REFUSED'`. Comentário com o motivo (RN-COM-11, issue 885) e a reversão manual (lista de V50). RLS, tabelas e seed não mudam.
- Regra (back-end, `backend/src/main/java/br/com/ctcore/`):
  - `mail/EmailTemplate.java`: `PAYMENT_REFUSED("mail.payment-refused", false, true, Kind.ALWAYS)`, com Javadoc (RN-COM-11: link "Pagar de novo", valor, meio, referências). Não entra no catálogo editável (`TextModels`), RN-COM-12.
  - `backend/src/main/resources/messages.properties`: `mail.payment-refused.subject=Pagamento não aprovado`; `mail.payment-refused.body`, por exemplo "O pagamento de {1} por {2}, referente a {3}, não foi aprovado. Nada foi cobrado e as cobranças continuam em aberto. Use o botão para pagar de novo pelo portal."; `mail.payment-refused.button=Pagar de novo`. Sem dado do cartão, WhatsApp, boleto ou débito automático.
  - `payment/ReceiptMailer.java`: método novo `refused(UUID org, String to, long amountCents, String method, String references)`: sem endereço (`null` ou sem `@`) não grava nada; chama `email.send(org, to.strip(), EmailTemplate.PAYMENT_REFUSED, baseUrl + "/portal/financeiro", ReceiptPdf.money(amountCents), ReceiptPdf.method(method), references)`; `RuntimeException` é engolida com `LOG.warn` só com a classe do erro (nem endereço nem texto). Javadoc da classe passa a citar o e-mail de recusa.
  - `payment/PaymentConfirmations.java`, `refuse`: lê o endereço (`select acc.email from payment_attempt pa join account acc on acc.id = pa.created_by_account_id where pa.id = :a`, como `settle`); sem conta, o pagador da primeira cobrança da tentativa (`coalesce(ga.email, s.email)`, a mesma consulta de `Payments.recordConfirmed`, sobre `min(charge_id)` de `payment_attempt_charge`); as referências da tentativa (`string_agg` de `PortalFinance.REFERENCE` com `PortalFinance.JOIN`, ordenadas, separadas por ", "); o meio é `PIX` → `PIX_MP` (como em `settle`) e os demais como estão. Acrescenta a `after` `mailer.refused(org, to, a.amountCents(), method, references)`, depois da notificação. A unicidade por tentativa vem da transição única sob a trava da linha (`for update` + `FROM`): a segunda recusa devolve `DUPLICATE` sem chamar `refuse` (R2, sem tabela nova).
- API: não muda (sem rota nova; `docs/openapi.yaml` e MSW não mudam; a resposta `REFUSED` do `POST` é a mesma).
- Interface: não muda.
- Segurança: o endereço vem do cadastro da conta, nunca do cliente, e não vai a log. O token do cartão nunca chega ao `PaymentConfirmations` (fica no `PaymentAttempts`/provedor); o e-mail só usa valor, meio e referências (AGENTS.md: e-mails sem dado de cartão; RN-PAG-08). Nenhuma permissão nova.
- Arquivos (back-end): `backend/src/main/resources/db/migration/V86__email_payment_refused.sql` (a criar); `mail/EmailTemplate.java`; `payment/ReceiptMailer.java` (`refused`); `payment/PaymentConfirmations.java` (`refuse`); `src/main/resources/messages.properties`.
- Testes (back-end, em `backend/src/test/java/br/com/ctcore/payment/`): `PaymentConfirmationsIT` (CA1, CA2, CA6 a CA10; `@MockitoSpyBean EmailService` para o erro, como `PaymentProofsIT`; remetente que falha como no `EmailServiceIT`/`ReceiptEmailIT`); `PortalPaymentsIT` (CA3, CA5, com `REFUSED_CARD` de `PortalPaymentBase`); `PaymentReconciliationIT` (CA4).
- Contagem: 5 arquivos de código (1 migração, 3 classes, 1 de textos) e 3 de teste (só para medir).
- Reuso: `PaymentConfirmations.refuse` e o padrão `after` (efeitos depois do commit), a consulta de endereço de `settle` (D1 da #102) e a de `Payments.recordConfirmed`, `ReceiptMailer` (base-url, `EmailService`), `ReceiptPdf.money` e `ReceiptPdf.method`, `PortalFinance.REFERENCE`/`JOIN`, `EmailService.send(org, …)` (SKIPPED, fila de nova tentativa, RN-COM-13 por `Kind.ALWAYS`).
- Riscos: `payment` exige 100% de linhas no JaCoCo (os caminhos sem conta, sem endereço e com `EmailService` que lança precisam de teste; CA6, CA7); testes antigos que contam `email_message` depois de uma recusa (ex.: `PortalPaymentsIT` CA2 da #100, `PaymentConfirmationsIT.refuses`, "sem e-mail urgente") podem precisar filtrar por `template`; a migração repete a lista da V50 inteira, e esquecer um nome quebra o envio desse modelo (os ITs de cada e-mail pegam).

## 5. Tarefas

- [x] T1: migração V86, `EmailTemplate.PAYMENT_REFUSED`, textos em `messages.properties`, `ReceiptMailer.refused` e `PaymentConfirmations.refuse` mandando o e-mail depois do commit, com os testes do `apply` — cobre CA1, CA2, CA6, CA7, CA8, CA9, CA10 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PaymentConfirmationsIT -Djacoco.skip=true`
- [x] T2: testes da recusa na hora do cartão (sem dado do cartão no e-mail, mesmo id sem segundo e-mail) e da conciliação; ajustar contagens de `email_message` em testes antigos de recusa, se mudarem — cobre CA3, CA4, CA5 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='PortalPaymentsIT,PaymentReconciliationIT' -Djacoco.skip=true`

## 6. Decisões

- D1 (muda o comportamento): o destinatário é a conta que iniciou a tentativa (`created_by_account_id`), com o fallback do recibo (pagador da cobrança), como a issue propõe e a D1 da #102 já faz. Para tentativa sem conta com várias cobranças, vale o pagador da primeira (`min(charge_id)`): quem paga todas é a mesma pessoa (`requirePayer`), e só tentativas anteriores à V84 não têm conta. Alternativa descartada: um e-mail por pagador distinto, que não acontece no fluxo atual.
- D2 (muda o comportamento): um e-mail por tentativa (não por cobrança, diferente do recibo), com valor total, meio, todas as referências e o link `/portal/financeiro` sem cobrança escolhida, porque a recusa é da tentativa inteira e o aluno escolhe de novo o que pagar. Alternativa descartada: `ChargeNoticeJob.payLink` (`?cobranca=<id>`), que aponta uma cobrança só. O texto do canvas (final do cartão, "Pix ou boleto") não entra: o cartão é proibido no e-mail e o boleto não existe na 1.0 (RNF-57).
- D3: a unicidade por tentativa vem da transição única `CREATED` → `REFUSED` sob a trava da linha, que já garante a notificação única da #100; sem coluna nem tabela nova. Alternativa descartada: marcar o envio na tentativa.
- D4 (muda o comportamento): o "Pronto quando" pede o remetente e o responder-para da RN-COM-10, mas nenhum e-mail do sistema os aplica hoje: a porta `EmailSender` só tem destinatário, assunto e corpo, e o remetente com o nome da unidade é entrega da #176 (Sprint 22, adaptador real de e-mail). Este item grava o e-mail como os demais e-mails de pagamento (organização da tentativa, mesmo `EmailService`), e o critério fica atendido no que depende dele (CA1 confere a organização); o nome da unidade e o responder-para chegam a todos os e-mails juntos na #176. Alternativa descartada: mudar a porta e o `email_message` só para este e-mail, o que deixaria o recibo e a cobrança com outro remetente e anteciparia a #176.
- D5: o e-mail fica em `ReceiptMailer` (que já tem o `EmailService` e a URL base e é usado pelo `PaymentConfirmations`), sem classe nova. Alternativa: um `RefusalMailer` próprio, só com um método.
- Suposição: o `PaymentAttempts.start` dos testes grava a conta que iniciou (V84, #102); se algum helper criar tentativa sem conta, ele serve de caso para o fallback (CA6).
- Suposição: nenhum teste ou tela lista os nomes de `EmailTemplate` (conferido: OpenAPI e front não os expõem); se algum IT de registro de e-mails contar os modelos, ele muda junto na T1.

## Construção

- T1 — arquivos: `backend/src/main/resources/db/migration/V86__email_payment_refused.sql` (novo), `mail/EmailTemplate.java` (`PAYMENT_REFUSED`, `Kind.ALWAYS`, link), `resources/messages.properties` (assunto, texto e botão "Pagar de novo"), `payment/ReceiptMailer.java` (`refused`, engole `RuntimeException` com log só da classe do erro), `payment/PaymentConfirmations.java` (`refuse` lê endereço, referências e meio e agenda `mailer.refused` em `after`), `PaymentConfirmationsIT` (5 testes novos: CA1/CA2/CA10, CA6, CA7/CA9, CA7 com `EmailService` que lança e log conferido, CA8 com `EmailSender` que lança) — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=PaymentConfirmationsIT -Djacoco.skip=true` → 17 testes, 0 falhas
- T2 — arquivos: `PortalPaymentsIT` (`cardRefusedMail`: CA3, CA5), `PaymentReconciliationIT` (`hourlyRefusedMail`: CA4); nenhum teste antigo precisou mudar de contagem — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='PortalPaymentsIT,PaymentReconciliationIT' -Djacoco.skip=true` → 17 + 6 testes, 0 falhas

Testes do item: os dois comandos acima → PaymentConfirmationsIT 17/17, PortalPaymentsIT 17/17, PaymentReconciliationIT 6/6.
Regressão: não roda nesta fase (AGENTS.md, "Quem roda o quê").
Desvios:
- O fallback sem conta usa `order by charge_id limit 1` em vez de `min(charge_id)`: o PostgreSQL 16 não tem `min` para `uuid`; mesma ordem do `settle`. Endereço da conta e do pagador saem numa consulta só (`coalesce` das duas).
- As referências saem ordenadas por `reference_month` e depois `id` da cobrança, separadas por ", ".
- `EmailRegistryIT.registry` já percorre todos os `EmailTemplate` e confere assunto e texto do modelo novo; não mudou.
Referências visuais: nenhuma (item só do back-end).
Não é do item: `specs/backlog.md` já estava alterado antes desta sessão (fase 1/2).

## Verificação

### Rodada 1 — OK — 2026-12-10, estado cca2281a90b17dd8d13ee73a3cef92ec343e96b5

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `PaymentConfirmationsIT.refusedMailToWhoPaid`: um `PAYMENT_REFUSED` para o e-mail da conta do responsável, `organization_id` da tentativa, assunto "Pagamento não aprovado", corpo com "R$ 150,00", "Cartão de Débito", "Kimono", "Faixa", `http://localhost:5173/portal/financeiro` e "Pagar de novo" |
| CA2 | PASSOU | mesmo teste: segundo `apply` devolve `DUPLICATE` e só uma mensagem no outbox (`hasSize(1)`); `refuse` só roda na transição única sob `for update` |
| CA3 | PASSOU | `PortalPaymentsIT.cardRefusedMail`: dois `POST` com o mesmo id → `REFUSED`, `containsExactly("recusa@portal.example:SENT")` |
| CA4 | PASSOU | `PaymentReconciliationIT.hourlyRefusedMail`: `runHourly` duas vezes → tentativa `REFUSED` e um só e-mail para a conta que iniciou |
| CA5 | PASSOU | `PortalPaymentsIT.cardRefusedMail`: assunto e corpo sem o token, "4111", "0002", "WhatsApp", "validade", "cvv", "final", "boleto", "débito automático" |
| CA6 | PASSOU | `PaymentConfirmationsIT.refusedMailFallbackAndNoAddress`: sem conta vai ao e-mail do aluno pagador; pagador sem e-mail não grava e a tentativa fica `REFUSED` |
| CA7 | PASSOU | `refusedMailProblemAndOptOut` (`SKIPPED`/`EMAIL_PROBLEM`) e `refusedMailServiceFailure` (`APPLIED`, `REFUSED`, notificação da gestão, log só com "IllegalStateException", sem endereço nem texto) |
| CA8 | PASSOU | `refusedMailSenderFailure`: `PENDING` com `next_attempt_at` preenchido |
| CA9 | PASSOU | `refusedMailProblemAndOptOut`: `announcement_email = false` → `SENT` |
| CA10 | PASSOU | V86 aplicada nos ITs (lista igual à da V50 mais `PAYMENT_REFUSED`, conferida no diff); `EmailTemplate.PAYMENT_REFUSED` com `Kind.ALWAYS` (assert no CA1); sem chave em `TextModels` |

Comandos:
- `./backend/mvnw -f backend/pom.xml -q test` → exit 0; 201 testes, 0 falhas, 0 erros
- `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test='PaymentConfirmationsIT,PortalPaymentsIT,PaymentReconciliationIT' -Djacoco.skip=true` → 40 testes (17 + 17 + 6), 0 falhas
- Front-end não tocado: lint, typecheck, build, `npm test`, e2e e visual não se aplicam (nenhuma tela; "Telas que este item pode mudar: nenhuma").
- Só no CI (não muda o resultado): `mvnw verify` completo com JaCoCo (100% no pacote `payment`).

Card × especificação: os quatro pontos a decidir viraram R1 a R5; o "Pronto quando" do remetente e responder-para (RN-COM-10) fica com a D4, coberto pela #176 (aberta, Sprint 22, cita RN-COM-10 e o remetente com o nome da unidade).

Achados:
- sugestão, código, `PaymentConfirmationsIT.java` e `PortalPaymentsIT.java`/`PaymentReconciliationIT.java` — nomes totalmente qualificados no meio do código (`org.springframework...MockitoSpyBean`, `br.com.ctcore.audit.AuditActor`, `br.com.ctcore.integration.Outbox.Message`) em vez de `import`; só legibilidade.
- sugestão, código, `PaymentConfirmationsIT.java` (campos `email` e `sender`) — o `@MockitoSpyBean` de `EmailService` e `EmailSender` no `PaymentConfirmationsIT` cria um contexto Spring à parte para a classe; aceitável, mas pesa no tempo do `verify`.

## Entrega

- O que muda: e-mail `PAYMENT_REFUSED` ("Pagamento não aprovado") ao pagador quando uma tentativa online passa a `REFUSED`, depois do commit, pelo `PaymentConfirmations.apply` (resposta na hora do cartão, aviso do provedor e conciliação). Destinatário: a conta que iniciou a tentativa; sem conta, o pagador da primeira cobrança. Um e-mail por tentativa; traz valor, meio, referências e o botão "Pagar de novo" para `/portal/financeiro`, sem dado de cartão. Migração V86 (lista de `template` com `PAYMENT_REFUSED`), `EmailTemplate.PAYMENT_REFUSED` (`Kind.ALWAYS`, fora do catálogo editável), textos em `messages.properties`, `ReceiptMailer.refused`.
- Verificação: rodada 1 `OK` (estado `cca2281a`). Testes do item: `PaymentConfirmationsIT` 17/17, `PortalPaymentsIT` 17/17, `PaymentReconciliationIT` 6/6. Regressão local reduzida (`mvnw test`, 201 testes) passou na verificação. Sem tela, sem visual, sem e2e.
- Decisões que quem lê precisa saber: D1 (destinatário da conta que iniciou, com fallback do recibo), D2 (um e-mail por tentativa, link sem cobrança escolhida), D4 (remetente com o nome da unidade e responder-para ficam com a #176; o e-mail segue o caminho dos demais, com `organization_id` da tentativa).
- Limitações: o remetente e o responder-para da RN-COM-10 ainda não são aplicados (depende da #176); o envio segue a fila do `EmailService` (`PENDING` com nova tentativa), como os demais e-mails.
- Base: `dev` em c49ebd47, sem conflito; a branch já contém a base.
