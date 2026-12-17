# 148 — RF-CAD-03 · Aceite e pagamento da primeira fatura

Origem: issue #148 (marco 1.0, módulo: assinatura), comentário "Nota herdada" (P7: fatura de R$ 0) e `docs/especificacao/18-cadastro-da-organizacao.md` (fluxo 3 a 5, RN-CAD-04, RN-CAD-08, RF-CAD-03), `16-assinatura.md` (RN-ASS-25, RN-ASS-24). Canvas, só histórico: `CadastroPagamento.dc.html` (a faixa de alunos que ele mostra é anterior à RN-ASS-25 e não vale). Branch: `item/148-aceite-pagamento-primeira-fatura`.
Tempos: especificar 4 · construir 31 · verificar 30 (regressão 27; 1 rodada) · entregar 3

## 1. Objetivo

Dar ao futuro Coordenador a etapa final do cadastro, em tela pública: depois de confirmar o e-mail (#147), ele vê a **primeira fatura** (a base, o desconto do cupom com tipo, valor e ciclos, e o total), aceita os Termos de uso, o contrato de tratamento de dados e a política de privacidade, e paga por cartão, Pix ou boleto. **Só o pagamento confirmado cria a organização** (RN-CAD-04): unidade, configurações padrão, vínculo de Coordenador e assinatura Ativa com a primeira fatura quitada (RN-ASS-25, sem vagas). Fatura de R$ 0 (cupom de 100%) se confirma sozinha ao aceitar, e o uso do cupom conta aí (P7, RN-CAD-08). Cadastro sem pagamento em 7 dias é apagado, com lembrete por e-mail no 1º e no 5º dia (RN-CAD-04).

Fora do escopo: assistente de configuração (#149), "Primeiros passos" (#150), e-mails de boas-vindas dos dias 0, 2 e 5 (RN-CAD-07, itens do assistente), telefone e SMS (#177, P9), conexão real com o provedor de pagamento (Entrega 2), configurar as duas etapas (já é feito pelo login no primeiro acesso do Coordenador, RN-ACE-17), texto jurídico dos três documentos (D5).

## 2. Requisitos

- R1 (RF-CAD-03): a tela de aceite mostra a base, o desconto do cupom (tipo, valor, ciclos e o abatimento em reais) e o total; o valor é o da tabela de preços vigente e o do cupom do cadastro, sem vagas (RN-ASS-25, D4).
- R2: só se chega à fatura com o e-mail confirmado; cadastro inexistente ou vencido responde igual (404); e-mail não confirmado responde 409 `SIGNUP_EMAIL_PENDING`.
- R3: aceitar é marcar os três documentos; sem os três, não se paga nem se ativa; cada aceite grava documento, versão, data, hora, IP e, na ativação, a conta (RN-LGP-01, D5).
- R4: pagar por cartão, Pix ou boleto pela porta de pagamento, com chave de idempotência e o total calculado no servidor (nunca vindo do navegador); o código do cartão é de uso único e nunca é guardado nem registrado (RN-PAG-08, RN-ASS-06).
- R5 (RN-CAD-04): a organização, a unidade, as configurações padrão, o vínculo de Coordenador (conta nova ou a conta que o e-mail já tinha, RN-CAD-03) e a assinatura nascem **só** com o pagamento aprovado; recusado ou pendente não cria nada.
- R6 (RN-ASS-25): a primeira fatura nasce paga, só com a base e o desconto do cupom (se houver), e a assinatura fica Ativa; o desconto gasta um ciclo e o uso do cupom passa a contar.
- R7 (P7, D3): total zero não gera cobrança: ao aceitar, a organização é criada na hora, a fatura nasce quitada e o cupom conta.
- R8: Pix e boleto ficam pendentes; a tela consulta sozinha e avança quando o provedor aprova; cobrança expirada ou recusada libera nova tentativa; enquanto há uma pendente, outra é recusada (409 `PAYMENT_PENDING`, D9).
- R9 (RN-CAD-04): todo dia, cadastro com e-mail confirmado e sem pagamento recebe lembrete no 1º e no 5º dia, uma vez cada; cadastro sem pagamento com 7 dias é apagado, junto com seus envios, aceites e cobranças; cobrança paga e ainda não ativada é ativada antes de apagar (D10).
- R10: segurança das rotas públicas: CSRF, limite por IP, `signupId` e código do cartão fora de log, resposta sem dado pessoal além do necessário, e a ativação roda uma vez só (corrida entre a consulta da tela e a tarefa diária).
- R11: toda ação que altera dado é registrada: antes da organização, em `signup_acceptance` e `signup_charge` (D7); ao ativar, no `audit_log` da organização nova (`organization.created`, `subscription.opened`, `subscription.invoice_paid`).
- R12: a tela segue o padrão (carregando, erro, sem permissão e cadastro vencido; 360 px; axe nos dois temas; textos em `pt-BR.json`; padrão de rotas e telas), com a etapa "Aceite e pagamento" no cadastro de 3 etapas (D12).

## 3. Critérios de aceite

- CA1 (R1): dado cadastro com cupom de 20% por 3 ciclos e preço base de R$ 150,00, quando abre `GET /public/signup/{id}/first-invoice`, então vem base 15000, desconto `{kind: PERCENT, value: 20, cyclesTotal: 3, cents: 3000}` e total 12000; sem cupom, desconto nulo e total 15000; cupom fixo maior que a base dá total 0 (abatimento limitado à base).
- CA2 (R2): dado `signupId` inexistente ou vencido, então 404 `NOT_FOUND` igual na consulta e no pagamento; dado e-mail não confirmado, 409 `SIGNUP_EMAIL_PENDING` nos dois.
- CA3 (R3): dado `POST .../payment` sem um dos três aceites, então 400 `VALIDATION_ERROR` no campo, nada é cobrado nem criado; com os três, ficam três linhas em `signup_acceptance` com versão, data e IP, sem duplicar em nova tentativa.
- CA4 (R4, R5, R6): dado cartão com código aprovado, quando paga com `Idempotency-Key`, então 200 `{status: PAID}`; existe a organização com uma unidade (nome e cidade do cadastro), configurações padrão e faixas etárias padrão, a conta com vínculo de Coordenador ativo, assinatura `ACTIVE` com `activated_at`, e a fatura `PAID` com base, desconto e total iguais ao valor cobrado na porta, método `CREDIT_CARD` e id da cobrança; repetir com a mesma chave devolve o mesmo resultado sem segunda organização nem segunda cobrança.
- CA5 (R4, R5): dado cartão de final 0002 (recusado), então 200 `{status: REFUSED}`, nenhuma organização, e uma nova tentativa com outra chave é aceita; o código do cartão não aparece em `signup_charge`, no log nem no `audit_log`.
- CA6 (R5): dado e-mail que já tem conta (RN-CAD-03), quando ativa, então a senha da conta não muda e só nasce o vínculo de Coordenador; dado e-mail sem conta, a conta nasce `ACTIVE` com o hash guardado no cadastro, e o hash sai do `signup` depois.
- CA7 (R6): dado cupom de 20% por 3 ciclos, quando ativa, então `subscription_discount` tem origem `COUPON`, `cycles_used = 1`, e `coupon_check` do mesmo cupom e outro documento conta um uso a mais.
- CA8 (R7): dado cupom de 100%, quando `POST .../payment` só com os três aceites (sem meio), então 200 `{status: PAID}`, nenhuma chamada à porta de pagamento, fatura de total 0 `PAID` (método `FREE`), assinatura `ACTIVE` e uso do cupom contado; o mesmo `POST` sem cupom (total acima de 0) e sem meio dá 400.
- CA9 (R8): dado Pix, quando paga, então 200 `{status: PENDING, pixCode}` e nada de organização; um segundo `POST` responde 409 `PAYMENT_PENDING`; depois que a porta aprova a cobrança, `GET .../first-invoice` ativa e devolve `state: ACTIVE`; dado cobrança expirada na porta, o `GET` volta a `AWAITING` e um novo `POST` é aceito.
- CA10 (R9): dado relógio fixo, cadastro de e-mail confirmado criado há 1 dia, quando a tarefa diária roda, então um e-mail `SIGNUP_REMINDER` sai e rodar de novo no mesmo dia não repete; o mesmo no 5º dia; cadastro sem e-mail confirmado não recebe lembrete.
- CA11 (R9): dado cadastro sem pagamento com `expires_at` vencido (relógio fixo, 7 dias), quando a tarefa roda, então o cadastro e suas linhas de confirmação, aceite e cobrança somem; dado Pix aprovado na porta e cadastro vencido, então a organização é criada e o cadastro não é apagado.
- CA12 (R10): dado `POST` sem CSRF, 403; dado IP acima do limite, 429; duas ativações ao mesmo tempo (consulta da tela e tarefa) deixam uma só organização e uma só fatura; as respostas não trazem documento, telefone nem e-mail.
- CA13 (R11): dado o CA4, então há `audit_log` da organização com `organization.created` (conta nova como ator), `subscription.opened` e `subscription.invoice_paid`, sem senha, hash nem código de cartão.
- CA14 (isolamento): dado ativação, então só a organização nova ganha linhas (outra organização do teste fica igual) e, com o contexto de outra organização, o papel de execução não vê a assinatura nem a fatura criadas; as rotas públicas não aceitam nem usam sessão de gestão.
- CA15 (R12): dado `/cadastro/aceite/:signupId` em 360 px e 1440 px, nos dois temas, então sem rolagem horizontal e sem violação do axe nos estados dados, carregando, erro 500 ("Tentar de novo"), e-mail não confirmado (volta ao passo anterior), cadastro vencido (recomeçar), Pix pendente e organização ativada.
- CA16 (R1, R4, R8, R12): dado e2e `@critical`, quando preenche o cadastro, abre o link do e-mail, aceita e paga no cartão (MSW), então chega a "Sua academia está ativa" com o botão "Entrar", dentro da página pública; ao confirmar o e-mail a tela segue sozinha para o aceite.

## 4. Plano técnico

- Dados: `V101__signup_first_invoice.sql` (próximo número livre da `dev`: conferir com `bash infra/scripts/numeracao.sh` na construção). `signup` ganha `activated_at timestamptz`, `organization_id uuid` (sem chave estrangeira, como os registros que sobrevivem à limpeza dos testes... conferir se `references organization(id)` não atrapalha o `truncate cascade` dos testes; se atrapalhar, sem chave), `reminder1_sent_at`, `reminder5_sent_at`. Tabela `signup_acceptance` (id, `signup_id` references signup, `kind` em `TERMS`/`DPA`/`PRIVACY`, `version` int, `accepted_at`, `ip`; único `(signup_id, kind, version)`). Tabela `signup_charge` (id, `signup_id`, `method`, `amount_cents` > 0, `idempotency_key`, `gateway_charge_id`, `status` em `PENDING`/`PAID`/`REFUSED`/`EXPIRED`, `price_day date`, `created_at`, `ip`; único `(signup_id, idempotency_key)`). `signup_attempt.kind` aceita `PAY`. `email_message_template_check` ganha `SIGNUP_REMINDER` (lista da V100 mais um). Permissões ao papel de execução, no padrão da V98 e da V100: `update (activated_at, organization_id, account_id, password_hash, reminder1_sent_at, reminder5_sent_at)` em `signup`; `insert, select, update (status)` nas tabelas novas; `delete` em `signup`, `signup_confirmation`, `signup_acceptance` e `signup_charge` (a limpeza do 7º dia). Reverter à mão: drop das tabelas e das colunas, restaurar os dois checks. Sem seed novo (o `SeedDataIT` não muda).
- API (`docs/openapi.yaml`, `ContractRoutesTest`; públicas em `/api/v1/public/signup`, liberadas em `SecurityConfig` só esses caminhos, com CSRF no `POST`):
  - `GET /{signupId}/first-invoice` → 200 `{state: AWAITING|PENDING|ACTIVE, baseCents, discount: {kind, value, cyclesTotal, cents}|null, totalCents, methods: [CREDIT_CARD, PIX, BOLETO] (vazio se total 0), documents: [{kind, version}], pixCode|null}`; 404; 409 `SIGNUP_EMAIL_PENDING`. Com cobrança `PENDING`, consulta a porta e, se aprovada, ativa (D8).
  - `POST /{signupId}/payment` com cabeçalho `Idempotency-Key` e corpo `{accepted: {TERMS, DPA, PRIVACY}: true, method?, cardToken?, renewAutomatically?}` → 200 `{status: PAID|PENDING|REFUSED, pixCode|null}`; 400 (aceite faltando, meio faltando com total acima de 0, `cardToken` faltando no cartão); 404; 409 `SIGNUP_EMAIL_PENDING` ou `PAYMENT_PENDING`; 429; 503 `PAYMENT_UNAVAILABLE` (porta desligada).
  - Erros novos em `ErrorCode`: `SIGNUP_EMAIL_PENDING` (409), `PAYMENT_PENDING` (409), com mensagens em `messages.properties`.
- Regras (pacote `br.com.ctcore.signup`, a criar salvo onde dito):
  - `SignupFirstInvoice`: `view(signupId)` (monta o preview e, se há cobrança pendente, consulta e ativa) e `pay(signupId, request, key, ip)` (confere e-mail, aceites, total, idempotência, pendente; grava `signup_acceptance`; cobra pela `PaymentGateway` com chave `signup-<id>-<key>`; atualiza `signup_charge`; se aprovado ou total zero, chama a ativação). O preview é calculado com `Prices.at(dia)` e o cupom (`coupon` pelo `coupon_id` do cadastro, lido pela função existente `coupon_check` ou por consulta nova de leitura); o abatimento usa a mesma conta de `Discounts.best` (percentual truncado ao centavo; fixo limitado ao subtotal), extraída para um método estático de `Discounts`, para as duas contas nunca divergirem.
  - `SignupActivation` (uma transação, com trava na linha do `signup` e `activated_at is null`, para rodar uma só vez, R10): `Organizations.initialize` (`organization`, `unit` com nome da academia e nome curto derivado, cidade e UF do cadastro, configurações e faixas padrão), preenche `organization.holder_document`, `holder_name` e `billing_email` a partir do cadastro (colunas que `billing()` lê), conta (`AccountService`: reaproveita a conta do e-mail, mesmo a criada depois do cadastro, ou cria `ACTIVE` com o hash guardado; método novo que recebe o hash, sem tocar senha existente), vínculo `account_link` `COORDINATOR` `ACTIVE` com todas as unidades (padrão de `StaffUsers`), `Subscriptions.open(org, spec do cupom)` e, quando houve cobrança, quita a fatura com método e id da cobrança (novo método público em `Subscriptions`, que reaproveita `invoicePaid`; o preço usado é o do dia da cobrança, D4), `saveCard` quando o cartão pediu renovação (como `InvoicePayments.pay`), marca `signup.activated_at`, `organization_id`, `account_id` e apaga `password_hash`, grava `organization.created` na auditoria da organização.
  - `SignupDailyJob` (`@Scheduled` 03:30 de Brasília, `@SchedulerLock`, como `SubscriptionDailyJob`; `runOnce()` com relógio injetado para os testes): 1) confirma cobranças pendentes (ativa as aprovadas, marca `EXPIRED` as expiradas), 2) envia lembretes do 1º e do 5º dia, 3) apaga o cadastro vencido sem ativação, expirando antes na porta a cobrança pendente (melhor esforço). Uma transação por cadastro; falha de um vai para o log e não impede os outros.
  - E-mail: `EmailTemplate.SIGNUP_REMINDER("mail.signup-reminder", true, true, Kind.ALWAYS)`, chaves em `messages.properties` (dias que faltam) e método no `AccountMailer`/`EmailAccountMailer`, link `baseUrl + "/cadastro/aceite/" + signupId`.
  - `SignupRateLimit.Kind.PAY` com propriedade `ctcore.security.signup.pay-max-per-hour` (padrão 20).
- Interface (`frontend/src/features/signup/`): `AcceptPaymentPage` (a criar) na rota pública `/cadastro/aceite/:signupId`: `AuthShell`, linha "Etapa 3 de 3: Aceite e pagamento", `Line` da base, do desconto (com tipo, valor e ciclos) e do total, três `Checkbox`, `ChoiceCards` com os meios e `CardForm` (os mesmos de `PayInvoiceDialog`), botão "Pagar R$ X e ativar" (ou "Ativar minha academia" com total zero, sem escolha de meio), chave de idempotência por tentativa (como `PayInvoiceDialog`), tela de Pix/boleto pendente com código e consulta de 5 s (`useFirstInvoice` em `useSignup.ts`) mais "Já paguei", estado final "Sua academia está ativa" com o botão "Entrar" (`Link` para `/entrar`, nunca `<a href>`), estados de erro, e-mail não confirmado (link para `/cadastro`) e cadastro vencido. `ConfirmEmailStep`: ao confirmar, navega para `/cadastro/aceite/:signupId` (troca o estado "E-mail confirmado") e o contador vira "Etapa 2 de 3". `ConfirmEmailLinkPage`: o sucesso ganha o botão "Continuar o cadastro" para a mesma rota. `App.tsx`: rota pública nova; `routePattern.test.ts`: entra em `FIXAS`. MSW em `mocks/signup.ts`: `first-invoice` e `payment` com cenários (com e sem cupom, total zero, cartão aprovado e recusado, Pix pendente que aprova depois de N consultas, e-mail pendente, 404, 500) batendo com o OpenAPI. `pt-BR.json`: bloco `signup.payment` (régua de textos da base: iniciais maiúsculas conforme `textos.test.ts`). Visual: casos `cadastro-aceite` e `cadastro-aceite-pix` (1440 e 390, dois temas).
- Segurança: valor sempre do servidor; `cardToken` só em memória, nunca em tabela, log ou auditoria; `signupId` UUID aleatório, resposta sem documento, telefone nem e-mail (o e-mail só aparece mascarado, se aparecer); `Idempotency-Key` obrigatório; limite por IP; aceite e cobrança gravam IP; sem organização, sem RLS nas tabelas novas (como `signup`), e a criação da organização usa o contexto de provisionamento existente; ativação com trava e idempotente; senha nunca em log.
- Arquivos:
  - A criar (back-end): `signup/SignupFirstInvoice.java`, `signup/SignupActivation.java`, `signup/SignupDailyJob.java`, `V101__signup_first_invoice.sql`, testes `SignupFirstInvoiceIT.java`, `SignupActivationIT.java` (conta nova e existente, cupom, zero, corrida), `SignupDailyJobIT.java` (lembretes e limpeza, relógio fixo `MutableClock` do `SignupBase`).
  - A alterar (back-end): `signup/SignupController.java` (2 rotas), `signup/SignupRateLimit.java` (`Kind.PAY`), `subscription/Subscriptions.java` (quitar a primeira fatura com a cobrança), `subscription/Discounts.java` (conta do abatimento estática), `identity/AccountService.java` (criar com hash), `identity/AccountMailer.java` e `EmailAccountMailer.java`, `mail/EmailTemplate.java`, `messages.properties`, `api/error/ErrorCode.java`, `config/SecurityConfig.java`, `docs/openapi.yaml`, `signup/SignupBase.java` (limpeza também das tabelas novas).
  - A criar (front-end): `features/signup/AcceptPaymentPage.tsx` e seu teste, `frontend/e2e/cadastro-pagamento.spec.ts`.
  - A alterar (front-end): `features/signup/ConfirmEmailStep.tsx` e `ConfirmEmailLinkPage.tsx` (e seus testes), `useSignup.ts`, `App.tsx`, `mocks/signup.ts` (e `signup.msw.test.ts`), `i18n/pt-BR.json`, `test/routePattern.test.ts`, `visual/casos.ts`, `e2e/cadastro-email.spec.ts` e `e2e/cadastro.spec.ts` (o fim do fluxo muda), referências só das telas do item.
  - Documentação: `docs/especificacao/18-cadastro-da-organizacao.md` ganha a RN-CAD-09 (fatura zerada, P7), a nota do preço fixado e o fluxo 3 e 4 ajustados; `docs/especificacao/99-de-para*.md` só se pedirem o código novo.
- Reuso: `Organizations.initialize`, `AccountService`, `Subscriptions.open`/`invoicePaid`, `Invoicing`, `Discounts`, `Prices`, `PaymentGateway` (simulada), `CardForm`, `ChoiceCards`, `Checkbox`, `Line` (de `SummaryTab`), `Banner`, `AuthShell`, `Stepper`-linha de etapa do #147, `SignupRateLimit`, `Clock`, `EmailService`, `SubscriptionDailyJob` como modelo da tarefa, `Codes` não é preciso.
- Riscos: (a) a ativação mexe em várias tabelas de organização e na conta: tudo numa transação e coberta pelo IT de isolamento; (b) preço que mude entre a cobrança de um Pix e a ativação: a fatura usa o preço do dia da cobrança (D4), então o total bate com o cobrado; (c) corrida entre a consulta da tela e a tarefa: trava na linha do `signup`; (d) limpar o cadastro com cobrança paga: a tarefa ativa antes de apagar (R9); (e) o `vitest related` com `App.tsx` puxa quase toda a suíte (aprendizado da #147): na construção, rodar só os arquivos nomeados nas tarefas.

## 5. Tarefas

Etapa 1 — especificação, dados e regras do servidor.

- [x] T1: `docs/especificacao/18-cadastro-da-organizacao.md` com a RN-CAD-09 (fatura zerada confirma sozinha e o cupom conta), o preço fixado no dia da cobrança e o fluxo 3 a 5 ajustado — não cobre critério: a regra muda primeiro a especificação (AGENTS.md) — prova: conferência de leitura
- [x] T2: migração `V101__signup_first_invoice.sql` — não cobre critério: base de CA3 a CA14; confirma o número livre — prova: `bash infra/scripts/numeracao.sh` e a migração roda no IT da T4
- [x] T3: conta do abatimento estática em `Discounts`, `Subscriptions` quitando a primeira fatura com a cobrança, `AccountService` com hash — cobre CA4, CA6, CA7 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='Discounts*,Subscription*Test'` (se existirem) e o IT da T5
- [x] T4: `SignupFirstInvoice` (preview, aceite, cobrança, idempotência, pendente), rotas em `SignupController`, `ErrorCode`, `SecurityConfig`, `SignupRateLimit.Kind.PAY`, `docs/openapi.yaml` — cobre CA1, CA2, CA3, CA5, CA8, CA9, CA12 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=SignupFirstInvoiceIT -Djacoco.skip=true` e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T5: `SignupActivation` (organização, unidade, conta, vínculo, assinatura, fatura quitada, cartão guardado, auditoria, trava) — cobre CA4, CA6, CA7, CA8, CA12, CA13, CA14 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=SignupActivationIT -Djacoco.skip=true` (`truncate ... cascade` das tabelas usadas, incluindo as novas)

Etapa 2 — tarefa diária.

- [x] T6: `SignupDailyJob`, `EmailTemplate.SIGNUP_REMINDER`, mailer, `messages.properties` — cobre CA10, CA11 — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=SignupDailyJobIT -Djacoco.skip=true` (relógio fixo, agendadores desligados no perfil de teste)

Etapa 3 — front-end (de dentro de `frontend/`).

- [x] T7: handlers MSW (`first-invoice`, `payment`) com cenários, batendo com o OpenAPI — não cobre critério: base dos testes de tela e do visual — prova: `npx vitest run src/mocks/signup.msw.test.ts`
- [x] T8: `AcceptPaymentPage` (dados, aceite, meios, cartão, total zero, Pix pendente com consulta, ativada, erro, e-mail pendente, vencido), `useFirstInvoice`, textos em `pt-BR.json`, rota em `App.tsx`, `routePattern.test.ts` — cobre CA1 (lado da tela), CA8, CA9, CA15 — prova: `npx vitest run src/features/signup/AcceptPaymentPage.test.tsx src/test/routePattern.test.ts src/i18n` (relógio falso; axe a 360 px nos dois temas)
- [x] T9: `ConfirmEmailStep` navega ao aceite e o contador vira "de 3"; `ConfirmEmailLinkPage` com "Continuar o cadastro" — cobre CA16 (lado da tela) — prova: `npx vitest run src/features/signup`
- [x] T10: e2e `@critical` do cadastro até "Sua academia está ativa" e ajuste de `cadastro-email.spec.ts` e `cadastro.spec.ts` — cobre CA16 — prova: `npm run e2e -- cadastro`
- [x] T11: casos visuais `cadastro-aceite` e `cadastro-aceite-pix` (1440 e 390, dois temas) e referências só dessas telas; regerar as 4 de `cadastro-email` (o contador mudou, exceção do "Escopo das telas" registrada) — cobre CA15 — prova: `npm run test:visual:docker -- --update-snapshots -g "cadastro-aceite" --workers=2` e `-g "cadastro-email"`
- [x] T12: `npm run lint && npm run typecheck` e `npx vitest run` só nos arquivos do item mais `src/test/baseComponentClasses.test.ts`, `noInternalAnchors.test.ts`, `shell.test.ts`, `visual/casos.test.ts` — cobre "segue o padrão de rotas e telas" — prova: os comandos da própria tarefa

## 6. Decisões

- D1: o item é uma issue só, em três etapas (servidor, tarefa diária, front-end), um branch e um PR.
- D2 (muda o comportamento): a organização só nasce com o pagamento aprovado (ou fatura zerada); a cobrança é feita antes da organização e fica em `signup_charge`. Motivo: RN-CAD-04 e o comentário da #146 ("nada de organização existe até o pagamento"); assim o cadastro apagado no 7º dia não deixa organização para limpar. A "assinatura Aguardando pagamento" do fluxo 4 passa a ser o estado do cadastro (`state: AWAITING`); a situação `AWAITING_PAYMENT` da assinatura continua existindo para o caso que a #127 já cobre. Alternativa descartada: criar organização e assinatura `AWAITING_PAYMENT` antes de pagar (cria dado de organização que depois precisa ser apagado e abre a porta a organizações sem pagamento).
- D3 (muda o comportamento): fatura de R$ 0 (cupom de 100%, ou fixo maior que a base) não gera cobrança e se confirma ao aceitar; o uso do cupom conta nesse momento (P7, opção recomendada registrada na issue; RN-CAD-08). A pendência já está respondida pela opção recomendada, que vira a RN-CAD-09 (T1).
- D4: o preço é o vigente no dia da cobrança e é gravado em `signup_charge.price_day`; a ativação (que pode vir depois, no Pix) compõe a fatura com esse dia, para o total bater com o cobrado. A faixa de alunos do canvas antigo não existe (RN-ASS-25: a primeira fatura é só a base; a quantidade aproximada do cadastro é só informação).
- D5 (muda o comportamento): os três aceites são caixas obrigatórias com a versão `1` de cada documento (constante no servidor, subir a versão quando o texto mudar). Os textos não existem no repositório e as páginas públicas ainda não estão feitas, então a tela mostra só os nomes, sem link (RNF-57); quando as páginas entrarem, o link entra com elas. Pendência do dono, **que não trava o item**: fornecer o texto ou o endereço dos Termos de uso, do contrato de tratamento de dados e da política de privacidade, e dizer se a versão `1` vale. Enquanto isso, vale o registro do aceite por versão.
- D6: meios iguais aos de `InvoicePayments` (cartão, Pix, boleto); o cartão traz a caixa "renovação automática", ligada por padrão como na janela de pagar da assinatura, e o cartão é guardado só no cartão aprovado, na hora da ativação.
- D7 (desvio aceito, igual à D6 da #147): sem organização não há `audit_log`; o registro anterior à organização é `signup_acceptance` e `signup_charge` (data, IP, resultado); ao ativar, a auditoria da organização grava `organization.created` e os eventos da assinatura.
- D8: a consulta da cobrança pendente e a ativação ficam no `GET first-invoice`, pois a tela consulta de 5 em 5 segundos (mesma faixa e plano B da D7 da #147: até 5 s de atraso; o botão "Já paguei" consulta na hora) e não há webhook para um cadastro que ainda não tem organização. É um `GET` com efeito, documentado no OpenAPI. Alternativa descartada: `POST .../payment/check` separado (mais uma rota para o mesmo resultado).
- D9: com cobrança `PENDING`, outra tentativa responde 409 `PAYMENT_PENDING`; só recusa ou expiração libera. Trocar de meio no meio de um Pix arriscaria cobrar duas vezes e exigiria estorno. Plano B, se o dono quiser trocar de meio: cancelar a pendente na porta antes da nova (item novo).
- D10: lembrete só para e-mail confirmado (evita escrever a um endereço digitado errado), com o link `/cadastro/aceite/<signupId>`; cada lembrete sai uma vez (colunas `reminder1_sent_at` e `reminder5_sent_at`). O "1º dia" é 24 horas depois da criação e o "5º dia", 120 horas depois (relógio da JVM, sem data de unidade: o cadastro não tem unidade). O cadastro some quando `now >= expires_at` (7 dias depois da criação).
- D11: terminada a ativação, a tela leva a `/entrar`; a verificação em duas etapas é configurada no primeiro acesso, como já faz o login do Coordenador (RN-ACE-17). A passagem direta para o assistente é da #149.
- D12: o cadastro fica com três etapas ("Seus dados", "E-mail", "Aceite e pagamento"), em linha de texto como na #147 (o `Stepper` da base não serve a etapas que avançam sozinhas); o contador da etapa de e-mail passa de "de 2" a "de 3", e por isso as 4 referências visuais `cadastro-email` são regeradas (exceção 1 do "Escopo das telas": é consequência direta da nova etapa, com a imagem de diferença conferida).
- D13: conta nova do cadastro nasce `ACTIVE` com o hash já guardado; se o e-mail ganhou conta depois do cadastro, a conta existente é reaproveitada sem mudar a senha (RN-CAD-03, RN-ACE-09).
- Suposição: o preço é o mesmo da tabela `subscription_price` que a #127 usa (`Prices.at`); se o dono quiser preço de lançamento próprio para o cadastro, é mudança de produto.
- Suposição: o cartão aprovado na hora e o Pix aprovado depois seguem o mesmo caminho de ativação; no provedor real (Entrega 2) o webhook poderá chamar a mesma ativação.
- Suposição: o nome curto da unidade é derivado do nome da academia (até o limite da coluna, com o ajuste de repetição que `unit_short_name_history` já exige); se a regra de nome curto mudar, a construção segue a existente.

## Construção

- T1: `docs/especificacao/18-cadastro-da-organizacao.md` (passos 4 e 5 do fluxo, RN-CAD-09). Prova: lido junto com o OpenAPI nos testes de contrato.
- T2: `V101__signup_first_invoice.sql`. Prova: `SignupFirstInvoiceIT`, `SignupActivationIT`, `SignupDailyJobIT` (Flyway aplica a migração no Testcontainers). Passou.
- T3: `Discounts.abatement`, `Subscriptions.open(org, coupon, priceDay)` e `payFirstInvoice`. Prova: `-Dtest='OpenApiContractTest,ContractRoutesTest,Discount*,Subscription*Test'` e os IT de assinatura/cadastro (`SignupIT`, `SignupEmailConfirmationIT`, `EmailRegistryIT`). Passou.
- T4: `SignupFirstInvoice`, rotas no `SignupController`, `SignupRateLimit.Kind.PAY`, `SecurityConfig`, OpenAPI. Prova: `mvnw verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=SignupFirstInvoiceIT -Djacoco.skip=true` (8 testes). Passou.
- T5: `SignupActivation`. Prova: mesmo comando com `-Dit.test=SignupActivationIT` (4 testes). Passou.
- T6: `SignupDailyJob`, `SIGNUP_REMINDER`, mailer, mensagens. Prova: `-Dit.test=SignupDailyJobIT` (2 testes). Passou.
- T7: `frontend/src/mocks/signup.ts` (first-invoice e payment) e `signup.msw.test.ts`. Prova: `npx vitest run src/mocks/signup.msw.test.ts`. Passou.
- T8: `AcceptPaymentPage.tsx`, `useFirstInvoice` em `useSignup.ts`, textos `signup.payment.*`, rota em `App.tsx`, `routePattern.test.ts`. Prova: `npx vitest run src/features/signup src/test/routePattern.test.ts src/i18n` (13 testes da página, axe a 360 px nos dois temas). Passou.
- T9: `ConfirmEmailStep` (navega ao aceite, contador "de 3") e `ConfirmEmailLinkPage` (Continuar o Cadastro) com testes. Prova: `npx vitest run src/features/signup`. Passou.
- T10: `e2e/cadastro-pagamento.spec.ts` e comentário de `cadastro-email.spec.ts`. Prova: `npm run e2e -- cadastro` (3 passaram).
- T11: casos `cadastro-aceite` e `cadastro-aceite-pix` em `visual/casos.ts`. Prova: `npm run test:visual:docker -- --update-snapshots -g "cadastro-aceite|cadastro-email" --workers=2` (16 passaram). Imagens conferidas (aceite 390 claro, Pix 1440 escuro).
  Referências visuais: novas `cadastro-aceite-{1440,390}-{claro,escuro}.png` e `cadastro-aceite-pix-{1440,390}-{claro,escuro}.png`; regeradas `cadastro-email-{1440,390}-{claro,escuro}.png` (exceção 1 de "Escopo das telas": o contador virou "Etapa 2 de 3"; a tela é a própria do item).
- T12: `npm run lint` e `npm run typecheck` limpos; `npx vitest run` em `src/features/signup`, `src/mocks/signup.msw.test.ts`, `routePattern`, `baseComponentClasses`, `noInternalAnchors`, `shell`, `src/i18n`, `visual/casos.test.ts`: 14 arquivos, 318 testes. Passou.

Desvios:
- CA8: a fatura zerada nasce PAID, mas `payment_method` fica nulo (a restrição da V93 só aceita PIX, CREDIT_CARD e BOLETO); "FREE" fica só na auditoria (`after_data->>'method'`), como o `open()` já fazia. O IT confere nulo mais o valor da auditoria.
- `holder_name` da organização recebe o nome do responsável (o cadastro não coleta outro nome de titular).
- Botão de pagar fica desabilitado até os três aceites (em vez de erro ao enviar), porque o `CardForm` valida o cartão antes do envio.

Não é do item: nenhum.

## Verificação

### Rodada 1 — OK — 2026-12-17, estado 1c1780fb685c0ce37cf582163b256bc6a48e08ac

| Critério | Status | Evidência |
|---|---|---|
| CA1 | PASSOU | `SignupFirstInvoiceIT.preview` (com cupom, sem cupom, fixo maior que a base) |
| CA2 | PASSOU | `SignupFirstInvoiceIT.access` (404 igual e 409 `SIGNUP_EMAIL_PENDING`) |
| CA3 | PASSOU | `SignupFirstInvoiceIT.acceptance` |
| CA4 | PASSOU | `SignupFirstInvoiceIT.cardApproved` (inclui idempotência) |
| CA5 | PASSOU | `SignupFirstInvoiceIT.cardRefused` |
| CA6 | PASSOU | `SignupActivationIT.accounts` |
| CA7 | PASSOU | `SignupActivationIT.couponUse` |
| CA8 | PASSOU | `SignupFirstInvoiceIT.freeInvoice` (desvio aceito: `payment_method` nulo, "FREE" na auditoria; ver "Desvios" da Construção) |
| CA9 | PASSOU | `SignupFirstInvoiceIT.pix` |
| CA10 | PASSOU | `SignupDailyJobIT.reminders` |
| CA11 | PASSOU | `SignupDailyJobIT.erases` (inclui Pix aprovado com cadastro vencido) |
| CA12 | PASSOU | `SignupFirstInvoiceIT.security` (403, 429) e `SignupActivationIT.race` |
| CA13 | PASSOU | `SignupFirstInvoiceIT` linhas 107-108 (`organization.created`, `subscription.opened`, `subscription.invoice_paid`) |
| CA14 | PASSOU | `SignupActivationIT.isolation` |
| CA15 | PASSOU | `AcceptPaymentPage.test.tsx` (axe a 360 px, dois temas) e visual `cadastro-aceite`, `cadastro-aceite-pix`, `cadastro-email` (16 de 16, sem `--update-snapshots`) |
| CA16 | PASSOU | `npm run e2e -- cadastro`: 3 passaram, incluindo `cadastro-pagamento.spec.ts` |

Comandos:
- `bash infra/scripts/numeracao.sh`: ok
- `./backend/mvnw -f backend/pom.xml test`: 219 testes, 0 falhas (inclui `OpenApiContractTest` e `ContractRoutesTest`)
- `mvnw verify -Dtest=NaoExiste ... -Dit.test=<Classe> -Djacoco.skip=true`: `SignupFirstInvoiceIT` 8, `SignupActivationIT` 4, `SignupDailyJobIT` 2, todos passaram
- front: `npm run lint`, `npm run typecheck`, `npm run build`: limpos; `npm test`: 363 arquivos, 4252 testes passaram
- `npm run e2e -- cadastro`: 3 passaram
- `npm run test:visual:docker -- -g "cadastro-aceite|cadastro-email" --workers=2`: 16 passaram
- Logs: `C:/Users/natha/AppData/Local/Temp/v148/`

Instáveis: nenhum.
Achados:
- sugestão, código, `SignupFirstInvoice.pay` — com total acima de 0, os aceites são gravados antes de a porta cobrar (correto para o registro), mas uma recusa repetida regrava só por `on conflict do nothing`; sem impacto.
- sugestão, especificação — D5 segue como pendência do dono (texto dos três documentos), não trava o item.

## Entrega

- O que muda: o cadastro ganha o aceite e o pagamento da primeira fatura (RF-CAD-03). Rota pública `/cadastro/aceite/:signupId` (`AcceptPaymentPage`); rotas `first-invoice` (prévia, consulta e ativação) e `payment` no OpenAPI; migração `V101__signup_first_invoice.sql`; `SignupFirstInvoice`, `SignupActivation` e o job diário de lembretes e expiração (`SignupDailyJob`). A organização só nasce com o pagamento aprovado ou a fatura zerada (D2). A etapa de e-mail passa a levar ao aceite (contador "de 3").
- Como foi verificado: rodada 1 `OK`, estado `1c1780fb`, com CA1 a CA16 passando. Backend: 219 testes; `SignupFirstInvoiceIT` (8), `SignupActivationIT` (4) e `SignupDailyJobIT` (2). Front: lint, typecheck e build limpos; 363 arquivos e 4252 testes; `npm run e2e -- cadastro` (3); visual dos casos `cadastro-aceite` e `cadastro-email` (16, sem `--update-snapshots`).
- Decisões: D1 a D13 no arquivo do item. D2, D3 e D5 mudam comportamento. Desvios aceitos (em "Desvios" da Construção): CA8 grava `payment_method` nulo (a restrição da V93 não aceita "FREE"); `holder_name` recebe o nome do responsável; o botão de pagar fica desabilitado até os três aceites.
- Pendência para o dono (não trava o item): D5. Os textos dos três aceites ainda não existem no repositório; a tela mostra só os nomes, sem link (RNF-57). Registrada como comentário na issue #148, sem `depende de você`.
- Regressão local: não rodada nesta fase. A base `dev` (`ff6dd9c8`) não avançou desde a construção, e a regressão é da verificação; o CI do PR é a prova do conjunto.
- Referências visuais: novas `cadastro-aceite-{1440,390}-{claro,escuro}` e `cadastro-aceite-pix-{1440,390}-{claro,escuro}`; regeradas `cadastro-email-{1440,390}-{claro,escuro}` (exceção 1 de "Escopo das telas": o contador virou "Etapa 2 de 3").
- Repositório público: nenhum segredo nem dado real no diff; os dados de teste são fictícios.
- Limitação: nenhuma; o item não depende de conexão real.
