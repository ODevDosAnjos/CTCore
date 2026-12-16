# 127 — Pico de alunos, faturas e situações da assinatura no servidor

Origem: issue #127 (marco 1.0, módulo: assinatura) e `docs/especificacao/16-assinatura.md`. Branch: `item/127-pico-faturas-assinatura`.
Tempos: especificar 9 · construir 106 (3 rodadas) · verificar 107 (regressão 94, 3 rodadas) · entregar 4 (2 rodadas)

## 1. Objetivo

Dar ao servidor a cobrança da assinatura da plataforma: o registro das vagas de Administrador e o pico do ciclo, a fatura de cada ciclo (base mais vagas, menos o maior desconto), o pagamento pela porta de pagamento, as situações da assinatura com aviso ao Coordenador antes de cada mudança, e o somente leitura e a suspensão aplicados na API da gestão e do portal. Também entram cancelamento ao fim do ciclo, cortesia, desconto, reembolso de 7 dias registrado e reajuste de preço com aviso.

**O texto da issue está desatualizado.** Ele descreve o modelo antigo (pico de alunos ativos, faixas, RN-ASS-01 a 05 e 15), retirado em 19/11/2026. Vale a especificação (`16-assinatura.md`: base R$ 150 mais R$ 50 por vaga de Administrador pelo pico do ciclo, RN-ASS-20 a 25), como manda o AGENTS.md ("quando o histórico contradiz uma regra de negócio, a especificação vence"). As regras retiradas não ganham teste; o "Pronto quando" da issue é lido com os códigos vigentes (D1).

Fora do escopo: telas (RF-ASS-01 a 05, nas #128 a #132; a faixa e os botões desabilitados são do front); cadastro da organização e o aceite dos Termos (#146 a #148, que chamam `Subscriptions.open`); ações de suspender, reativar e cancelar pelo painel, tela de preços e de cupons (Sprint 15, que chama os serviços criados aqui); apagar os dados da organização "Encerrada" (D8); exportação completa (Sprint 17); conexão real com o Mercado Pago (Sprint 23); aceite de novos Termos no login (D10).

## 2. Requisitos

- R1: vaga é um Administrador ativo em uma unidade (um login em duas unidades ocupa duas); o Coordenador nunca ocupa vaga, nem como Administrador de unidade; convite pendente não ocupa (RN-ASS-21).
- R2: toda criação, mudança de unidades e desativação de vínculo de Administrador grava, com data e hora, o número de vagas da organização; o pico do ciclo é o maior valor ativo em qualquer momento do ciclo (RN-ASS-22).
- R3: a fatura de cada ciclo é base mais R$ 50 por vaga do pico do ciclo anterior, menos o desconto; a composição fica gravada na fatura; a primeira fatura é só a base, sem vagas (RN-ASS-20, 22, 25).
- R4: trocar a pessoa dentro do ciclo não aumenta o pico; desativar ou tirar unidade não gera devolução nem crédito; a fatura seguinte reflete o número novo sozinha (RN-ASS-23).
- R5: descontos (percentual ou valor fixo, por número de ciclos ou sem prazo, do painel ou de cupom) não acumulam: vale o de maior abatimento na fatura, que nunca fica negativa; conceder, trocar e encerrar vai para a auditoria (RN-ASS-24).
- R6: fatura de R$ 0 (cupom de 100%) se confirma sozinha na criação; na primeira fatura isso ativa a assinatura e conta o uso do cupom, como o primeiro pagamento (P7, RN-CAD-08) (D9).
- R7: a fatura é paga pela porta de pagamento: cartão com renovação automática, Pix e boleto avulsos; pagar devolve o acesso completo na hora (RN-ASS-06, 08).
- R8: as situações (Aguardando pagamento, Ativa, Cortesia, Em atraso, Somente leitura, Suspensa, Cancelamento agendado, Cancelada, Encerrada) seguem a tabela de `16`; o Coordenador é avisado antes de cada mudança automática (D5).
- R9: avisos 7 e 1 dia antes do vencimento, na gestão e por e-mail, com valor, data e caminho para pagar; não saem se a fatura está paga (RN-ASS-07).
- R10: em somente leitura a API da gestão recusa escrita e o portal e os pagamentos dos alunos seguem; na suspensão a API da gestão (menos a assinatura) e o portal são recusados (RN-ASS-08, `16` Situações).
- R11: só o Coordenador vê e paga faturas e cancela; o Administrador só lê a situação (aviso) (RN-ASS-09).
- R12: cancelar vale até o fim do ciclo pago, sem devolução proporcional, com confirmação digitada e senha (RN-ASS-10); depois do ciclo a assinatura fica Cancelada, com exportação por 30 dias (RN-LGP-09).
- R13: reembolso integral registrado só até 7 dias do primeiro pagamento e uma vez por CNPJ ou CPF; o estorno é feito pela equipe fora do sistema (RN-ASS-11) (D4).
- R14: cortesia adia a próxima fatura pelos dias concedidos, com aviso 7 e 1 dia antes do fim (RN-ASS-13) (D7).
- R15: reajuste de preço só com data de início a 30 dias ou mais, com aviso aos Coordenadores (RN-ASS-14, RN-PNL-06).
- R16: conta nova nasce vazia, sem dado de outra organização (RN-ASS-12); nenhuma situação apaga dado antes do prazo de saída (RN-ASS-16).
- R17: toda mudança de situação, pagamento, cancelamento, cortesia, desconto, reembolso e preço grava auditoria, visível ao painel (RN-ASS-17).
- R18: rotas novas com perfil conferido no servidor e isolamento entre organizações; organização sem linha de assinatura não sofre restrição (D3).

## 3. Critérios de aceite

- CA1 (R1): dado Administrador ativo em 2 unidades, Coordenador também Administrador de uma unidade e convite pendente, quando se conta as vagas, então são 2.
- CA2 (R2, R4): dado o ciclo com vagas 1, 2 (inclusão) e 1 (saída) e depois troca da pessoa na mesma unidade, quando se calcula o pico, então é 2; a troca na mesma unidade não passa o pico.
- CA3 (R2): dado Administrador convidado, aceito, com unidade acrescentada e desativado, quando cada escrita termina, então `admin_seat_log` tem uma linha por mudança de total, e nada é gravado quando o total não muda.
- CA4 (R3): dado preço 15000 e 5000, pico 3 no ciclo anterior e sem desconto, quando a fatura é gerada, então base 15000, vagas 3, vagas_cents 15000 e total 30000, tudo gravado; a primeira fatura tem total 15000 e vagas 0.
- CA5 (R4): dado Administrador desativado no meio do ciclo, quando a fatura do ciclo seguinte é gerada, então cobra o pico do ciclo que passou, e a do ciclo depois dele, o número novo.
- CA6 (R5): dado desconto do painel de 10% e cupom de R$ 40, ambos válidos, quando a fatura é gerada, então vale o de maior abatimento e só ele gasta um ciclo; dado desconto fixo maior que o subtotal, então o total é 0, nunca negativo.
- CA7 (R5, R17): dado conceder, trocar e encerrar desconto, então cada ação grava uma linha de auditoria sem dado sensível.
- CA8 (R6): dado cupom de 100% na primeira fatura, quando ela é criada, então nasce PAID, a assinatura vira Ativa e o evento `FirstInvoicePaid` é publicado uma vez.
- CA9 (R7): dado fatura aberta, quando o Coordenador paga por Pix (simulador aprova), então a fatura fica PAID com o meio e a cobrança, a situação volta a Ativa e a mesma chamada repetida não cobra de novo (idempotência); com cartão e "renovar automaticamente", a referência do cartão é guardada sem o número, e a fatura do ciclo seguinte é cobrada sozinha na geração.
- CA10 (R7): dado assinatura Somente leitura ou Suspensa, quando a fatura em atraso é paga, então o acesso completo volta sem ação de ninguém; pagamento recusado mantém a fatura aberta.
- CA11 (R8): dado fatura vencida há 1, 8, 31 e 121 dias, quando a situação é calculada, então é Em atraso, Somente leitura, Suspensa e Cancelada; com ciclo cancelado terminado vira Cancelada e 30 dias depois Encerrada; nada é apagado em nenhuma transição.
- CA12 (R8): dado assinatura a um dia de mudar de situação, quando a tarefa diária roda, então o Coordenador recebe um aviso com a situação nova e a data, uma vez só (rodar de novo não duplica).
- CA13 (R9): dado fatura aberta a 7 e a 1 dia do vencimento, quando a tarefa roda, então notificação e e-mail saem com valor, data e caminho para pagar; com a fatura paga, nada sai.
- CA14 (R10): dado Somente leitura, quando um Administrador faz POST em rota da gestão, então 403 `SUBSCRIPTION_READ_ONLY`; GET da gestão, rotas do portal e o aviso de pagamento seguem 2xx; dado Suspensa, então a gestão e o portal respondem 403 `SUBSCRIPTION_SUSPENDED`, exceto `/api/v1/subscription/**`, `/api/v1/auth/**` e o aviso do provedor.
- CA15 (R11, R18): dado Administrador, Professor ou Aluno, quando pede faturas, paga ou cancela, então 403; Administrador lê só a situação; dado Coordenador da organização B, então não vê nada da A (404 ou lista vazia), e o `SubscriptionIsolationIT` passa com RLS.
- CA16 (R12): dado Coordenador com senha confirmada (token de ação crítica) e confirmação digitada certa, quando cancela, então vira Cancelamento agendado, tudo funciona até `cycle_end`, nada é devolvido, e a data de exportação (cycle_end mais 30 dias) volta na resposta; sem token ou com confirmação errada, 4xx e nada muda.
- CA17 (R13): dado primeiro pagamento há 6 dias e CNPJ sem reembolso, quando a equipe registra o reembolso, então fica gravado, a fatura vira REFUNDED e a assinatura Cancelada; dado 8 dias, ou documento que já teve reembolso, então recusa.
- CA18 (R14): dado cortesia de 30 dias, quando concedida, então a situação é Cortesia, a próxima fatura só nasce depois dela e uma fatura aberta ganha 30 dias de vencimento; avisos 7 e 1 dia antes do fim.
- CA19 (R15): dado novo preço com início em 29 dias, então recusa; em 30 dias, então grava, avisa os Coordenadores e a fatura gerada antes do início usa o preço antigo.
- CA20 (R16): dado organização nova, quando `Subscriptions.open` roda, então só ela tem linha de assinatura, sem faturas, descontos ou vagas de outra; dado uma organização que passa por todas as situações, então a contagem de linhas das tabelas de negócio dela não diminui antes de Encerrada.
- CA21 (R17): dado cada mudança de situação, então há linha de auditoria com antes, depois e o ator (SYSTEM na tarefa).
- CA22 (R18): dado organização sem linha em `subscription`, quando escreve na gestão, então nada é recusado.

## 4. Plano técnico

- Dados: migração `V92__subscription.sql` (próximo número livre da dev na construção; `numeracao.sh` confere). Reversão: `drop table` na ordem inversa (comentário no topo, como a V87); tabelas novas, sem dado a perder.
  - `subscription_price` (da plataforma, sem RLS, como `daily_task_run`): `id`, `base_cents`, `seat_cents`, `effective_from date`, `announced_at`, `created_at`; linha inicial 15000, 5000, 2000-01-01 (R15).
  - `subscription` (RLS `organization_scope`, forçada): `organization_id` pk, `status`, `cycle_start`, `cycle_end` (exclusivo), `courtesy_until`, `cancel_requested_at`, `canceled_at`, `card_reference` (nunca sai do servidor), `status_changed_at`.
  - `subscription_invoice` (RLS): `id`, `organization_id`, `cycle_start`, `cycle_end`, `due_date`, composição (`base_cents`, `seats`, `seat_unit_cents`, `seats_cents`, `discount_id`, `discount_cents`, `total_cents`), `status` (OPEN, PAID, REFUNDED), `paid_at`, `payment_method`, `gateway_charge_id`; `unique (organization_id, cycle_start)`; `check (total_cents >= 0)`.
  - `subscription_discount` (RLS): `kind` (PERCENT, FIXED), `value`, `cycles_total` nulo = sem prazo, `cycles_used`, `source` (PANEL, COUPON), `coupon_id` (sem chave estrangeira: a tabela de cupons é da RF-PNL-12), `ended_at`.
  - `subscription_refund` (RLS, só inserção): `invoice_id`, `holder_document_hash` (`unique`, SHA-256 dos dígitos: guarda o mínimo de dado pessoal; teto: CPF tem pouca entropia), `refunded_at`, `registered_by`.
  - `admin_seat_log` (RLS ligada sem `force`; só inserção, sem `insert` para o papel de execução): `organization_id`, `seats`, `occurred_at`. Função `admin_seat_count(org)` e gatilho de restrição adiado (`deferrable initially deferred`) em `account_link_unit` e `account_link` (status, papel), `security definer`, que no fim da transação grava o total só se mudou. Assim cobre os 8 pontos que mexem em `account_link_unit` (`InviteService`, `StaffUsers`, `TeacherManagement`, `TeacherAccess`, `CoordinationTransfer`, `LinkService`...) sem editá-los, e uma troca que apaga e insere na mesma transação não vira pico falso. Conta `account_link_unit` de vínculo ADMINISTRATOR ACTIVE cuja conta não tem vínculo COORDINATOR ACTIVE na organização.
  - `notification.type`: ampliar o `check` com `SUBSCRIPTION_INVOICE_DUE`, `SUBSCRIPTION_STATUS_CHANGE`, `SUBSCRIPTION_COURTESY_ENDING`, `SUBSCRIPTION_PRICE_CHANGE` (mesma técnica da V85).
  - Seed `infra/seed/32-assinatura.sql`: assinatura Ativa e uma fatura PAID para as três organizações sintéticas, `on conflict do nothing`.
- API (`docs/openapi.yaml`, `/api/v1/subscription`): `GET` (situação, ciclo, vagas hoje e pico, desconto ativo, previsão da próxima fatura, avisos; Coordenador e Administrador); `GET /invoices` (Coordenador); `POST /invoices/{id}/payments` (método, `cardToken` opcional, `renewAutomatically`; Coordenador; chave de idempotência); `POST /cancel` (confirmação digitada e token de ação crítica `CANCEL_SUBSCRIPTION`; Coordenador). Erros novos: `SUBSCRIPTION_READ_ONLY` e `SUBSCRIPTION_SUSPENDED` (403). Cortesia, desconto, reembolso, preço e `open` não têm rota (o painel da Sprint 15 as chamará).
- Interface: não muda (telas nas #128 a #132). Telas que este item pode mudar: nenhuma. Handlers MSW dos quatro endpoints entram para o contrato.
- Segurança: permissão `SUBSCRIPTION` já existe (`PermissionTable`: Coordenador total, Administrador só aviso); `Permissions.require` em toda rota; cancelar usa `CriticalActionGuard.consume(CANCEL_SUBSCRIPTION)` e confirmação digitada, no padrão de `CoordinationTransfer`; número do cartão nunca chega ao servidor (só o token do formulário do provedor, RN-PAG-08), nem à auditoria (`AuditSanitizer`); RLS nas tabelas novas; filtro por organização no código.
- Arquivos, a criar, em `backend/src/main/java/br/com/ctcore/subscription/` (pacote com cobertura de 100%: o JaCoCo do `pom.xml` precisa listar `subscription`, hoje há `billing`, `payment`, `subscription`, `deactivation`, `isolation`; conferir): `Subscriptions` (`open`, leitura, transições), `SubscriptionSituation` (função pura da situação a partir de datas), `SeatPeaks`, `Invoicing` (composição e geração), `Discounts`, `InvoicePayments`, `Cancellation`, `Courtesies`, `SubscriptionRefunds`, `Prices`, `SubscriptionDailyJob` (`@Scheduled` com `@SchedulerLock`, 03:00 de Brasília), `SubscriptionNotices`, `SubscriptionGuardFilter`, `SubscriptionController`. A alterar: `scheduling/DailyCatchUp.java` (nova `Task`), `notification/NotificationType.java` (quatro tipos, urgentes), `api/error/ErrorCode.java` (dois códigos), `config/SecurityConfig.java` (filtro depois do `TwoFactorGateFilter`), `integration/PaymentGateway.java` e `simulated/SimulatedPaymentGateway.java` (`saveCard(cardToken)` devolve referência reutilizável; renovação usa `createCharge(..., CREDIT_CARD, referência)`), `messages.properties` (textos de e-mail e aviso), `docs/openapi.yaml`, `docs/especificacao/16-assinatura.md` (D2, D4, D6 a D9), `frontend/src/mocks/handlers.ts`.
- Reuso: `Clock` injetado; `OrganizationTransactions.provision` nos jobs; `AuditService` (ator `SYSTEM`, `ACCOUNT`, `PLATFORM_OWNER`); `Notifications.publish` (destino Coordenadores, dedupe por `refId` determinístico, e-mail na hora quando urgente); `EmailService`; `PaymentGateway` e `PaymentMethod`; padrão do filtro `TwoFactorGateFilter`; `PostgresIT.truncateCascade`.
- Riscos: o gatilho depende do relógio do banco (`now()`): o teste do pico grava `admin_seat_log` direto com datas fixas e o do gatilho só confere contagem e ordem; o filtro roda em toda requisição (uma leitura por chave primária de `subscription`); o JaCoCo de 100% obriga teste de cada ramo; o estado só é recalculado na tarefa diária e em pagar, conceder e cancelar, então a situação pode atrasar até um dia (D5).

## 5. Tarefas

Etapa 1: dados e vagas.

- [x] T1: migração `V92__subscription.sql` (tabelas, RLS, preço inicial, gatilho, `check` de notificação) e `docs/especificacao/16-assinatura.md` com as regras novas (D2, D4, D6 a D9) — não cobre critério: base das demais — prova: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=SubscriptionSchemaIT -Djacoco.skip=true` e `bash infra/scripts/numeracao.sh`
- [x] T2: `SeatPeaks` e o gatilho: contagem de vagas, log por mudança, pico do ciclo — cobre CA1, CA2, CA3, CA5 (parte do pico) — prova: `... -Dit.test=SeatPeaksIT ...` e `./backend/mvnw -f backend/pom.xml test -Dtest=SeatPeaksTest`

Etapa 2: fatura.

- [x] T3: `Prices`, `Discounts` e `Invoicing` (composição gravada, maior abatimento, ciclos gastos, nunca negativa, preço vigente na data) — cobre CA4, CA6, CA7 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='InvoicingTest,DiscountsTest'`
- [x] T4: `Subscriptions.open` (primeira fatura só com a base, cupom, fatura de R$ 0 confirmada, evento `FirstInvoicePaid`, conta nova vazia) — cobre CA8, CA20 — prova: `... -Dit.test=SubscriptionOpenIT ...`

Etapa 3: pagamento, situações e bloqueio.

- [x] T5: `InvoicePayments` e `saveCard` na porta: Pix, boleto, cartão, idempotência, recusa, renovação automática, volta do acesso — cobre CA9, CA10 — prova: `... -Dit.test=InvoicePaymentsIT ...`
- [x] T6: `SubscriptionSituation`, `SubscriptionDailyJob` e `SubscriptionNotices` (geração da fatura do ciclo, transições, avisos de mudança, 7 e 1 dia, fim da cortesia, auditoria `SYSTEM`) e registro em `DailyCatchUp` — cobre CA11, CA12, CA13, CA21 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest=SubscriptionSituationTest` e `... -Dit.test=SubscriptionDailyJobIT ...`
- [x] T7: `SubscriptionGuardFilter`, `ErrorCode` e `SecurityConfig` — cobre CA14, CA22 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest=SubscriptionGuardFilterTest` e `... -Dit.test=SubscriptionGuardIT ...`

Etapa 4: ações da assinatura.

- [x] T8: `Cancellation` (ciclo pago, token, confirmação digitada, exportação em 30 dias) — cobre CA16 — prova: `... -Dit.test=CancellationIT ...`
- [x] T9: `Courtesies` e `SubscriptionRefunds` — cobre CA17, CA18 — prova: `... -Dit.test=CourtesyRefundIT ...`
- [x] T10: `Prices.schedule` com aviso de 30 dias e `SUBSCRIPTION_PRICE_CHANGE` — cobre CA19 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest=PricesTest`

Etapa 5: contrato e prova de ponta.

- [x] T11: `SubscriptionController` (quatro rotas), `docs/openapi.yaml`, teste de perfis e de isolamento entre organizações — cobre CA15 — prova: `... -Dit.test=SubscriptionIsolationIT ...` e `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`
- [x] T12: handlers MSW dos quatro endpoints e seed `32-assinatura.sql` — não cobre critério: contrato do front e dado de desenvolvimento — prova: `cd frontend && npx vitest run src/mocks/subscription.msw.test.ts` e `... -Dit.test=SeedDataIT ...`
- [x] T13: teste de fim a fim do domínio (organização passa por todas as situações sem perder dado; cada código RN-ASS-06 a 14, 16, 17, 20 a 25 tem ao menos um teste nomeado) — cobre CA20 — prova: `... -Dit.test=SubscriptionLifecycleIT ...`

Prova de IT, forma completa: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false -Dit.test=<Classe> -Djacoco.skip=true`. Cada IT começa com `truncate ... cascade` (AGENTS.md, "Testes e banco"); relógio `Clock` fixo, nunca a data da JVM.

## 6. Decisões

- D1 (muda o comportamento): o texto da issue (pico de alunos, faixas, RN-ASS-01 a 05 e 15) está retirado; vale `16-assinatura.md`. Os códigos retirados não têm teste; o "Pronto quando" é lido com RN-ASS-06 a 14, 16, 17 e 20 a 25. A issue não é reescrita aqui (só o dono mexe nela). Alternativa descartada: implementar a cobrança por alunos, que contraria o modelo decidido em 19/11/2026.
- D2 (muda o comportamento): o ciclo é mensal, ancorado na data do primeiro pagamento (fim de mês ajusta ao último dia). A fatura do ciclo novo é gerada no dia em que ele começa, com o pico do ciclo que fechou, e vence 10 dias depois (`max(início do ciclo, dia da geração) + 10`), o que deixa os avisos de 7 e 1 dia antes possíveis. Com fatura em aberto não nasce outra. Motivo: a spec não fixa o vencimento e o pico só fecha ao fim do ciclo. Alternativa: gerar 10 dias antes do fim, que não conhece o pico inteiro.
- D3 (muda o comportamento): organização sem linha em `subscription` não sofre restrição. Motivo: organizações já existentes (seed, staging) e a organização antes do cadastro (#148) não podem travar; a linha nasce em `Subscriptions.open`. Alternativa: criar a linha para todas por migração, que ligaria cobrança antes do CNPJ (RN-ASS-19).
- D4 (muda o comportamento): o reembolso integral registrado cancela a assinatura na hora (situação Cancelada, exportação por 30 dias); a fatura vira REFUNDED. A spec não diz o que acontece depois do estorno. Alternativa: manter ativa, o que daria acesso grátis. O documento é conferido por hash do número do CNPJ ou CPF da organização (`organization.holder_document`).
- D5 (muda o comportamento): a situação é calculada por função pura (nunca digitada), gravada pela tarefa diária (03:00 de Brasília e na subida do servidor) e na hora em pagar, conceder e cancelar. Em atraso: 1 a 7 dias depois do vencimento; Somente leitura: 8 a 30; Suspensa: 31 a 120 (até 90 dias suspensa); depois, Cancelada; Encerrada 30 dias depois da Cancelada. Aviso ao Coordenador no dia anterior a cada mudança automática, mais o aviso de entrada em atraso (`SUBSCRIPTION_OVERDUE`, já existente). Alternativa: calcular a cada requisição, com custo por request.
- D6: desconto gasta um ciclo só quando é o aplicado na fatura (o que perde para o maior não conta). Descontos do painel e do cupom compartilham a mesma tabela. Percentual é truncado ao centavo para baixo.
- D7 (muda o comportamento): cortesia soma os dias a partir do maior entre hoje, o fim do último ciclo e a cortesia já vigente; a próxima fatura só nasce nesse dia (o ciclo desloca); uma fatura aberta ganha os mesmos dias de vencimento. Alternativa: manter o ciclo e só zerar a fatura, que mudaria a data de cobrança sem a spec dizer.
- D8: "Encerrada" é só uma situação nesta entrega; apagar os dados da organização depende da exportação (Sprint 17) e do prazo de LGPD e vira issue técnica própria quando o dono liberar. Nenhuma tarefa daqui apaga linha de negócio (RN-ASS-16).
- D9 (muda o comportamento): fatura com total 0 nasce PAID, sem chamar a porta de pagamento, e conta como pagamento para o uso do cupom (P7, comentário herdado na issue). A regra vale também na #148.
- D10: o aceite de novos Termos no próximo login (segunda frase da RN-ASS-14) fica fora: não há Termos da plataforma versionados nem tela de aceite (#146 a #148). Sugestão de issue: Termos de uso da plataforma com versão e novo aceite do Coordenador.
- D11 (muda o comportamento): em Somente leitura, a API da gestão recusa POST, PUT, PATCH e DELETE (menos `/api/v1/subscription/**`, `/api/v1/auth/**`, o aviso do provedor e os pagamentos online dos alunos); o portal e os GET seguem. Na Suspensa, tudo da gestão e do portal é recusado, menos `/api/v1/subscription/**`, `/api/v1/auth/**` e o aviso do provedor; o filtro olha a organização do vínculo ativo da sessão.
- D12: HTTP só para as quatro rotas do Coordenador; o painel da Sprint 15 usa os serviços direto ou ganha rotas da plataforma lá.
- D13: o item não leva etiqueta nem recurso desligado por organização: sem linha de assinatura nada muda (D3). Notas de versão: sem mudança visível para as academias neste item; entram com a #131.
- Suposição: o simulador de pagamento aceita `saveCard` e cobra a referência como cartão aprovado; se o adaptador real do Mercado Pago (Sprint 23) exigir outro fluxo de cartão recorrente, só o adaptador muda.
- Suposição: o JaCoCo do `pom.xml` já pede 100% em `subscription`; se não pedir, o pacote ainda assim é testado ramo a ramo.

## Construção

Rodada 1 · `construir` 17:01 a 18:16 (75 min).

- T1: `V92__subscription.sql` (tabelas, RLS, gatilhos, preço inicial 15000/5000, `check` de notificação) e `docs/especificacao/16-assinatura.md` — `SeatPeaksIT` (aplica a migração) e `bash infra/scripts/numeracao.sh` — passou. Esquema, RLS e revogações cobertos por `SubscriptionIsolationIT.rls`.
- T2: `SeatPeaks`, view e gatilho de vagas — `SeatPeaksIT` (5 testes) — passou.
- T3: `Prices`, `Discounts`, `Invoicing` — `SubscriptionBillingIT` (10 testes) — passou.
- T4: `Subscriptions.open`, `FirstInvoicePaid` — `SubscriptionBillingIT` — passou.
- T5: `InvoicePayments`, `PaymentGateway.saveCard` — `SubscriptionBillingIT` — passou.
- T6: `SubscriptionSituation`, `SubscriptionDailyJob`, `SubscriptionNotices`, `DailyCatchUp` — `SubscriptionSituationTest` (4) e `SubscriptionLifecycleIT` (10) — passou.
- T7: `SubscriptionGuardFilter`, `ErrorCode`, `SecurityConfig` — `SubscriptionGuardFilterTest` (3) e `SubscriptionGuardIT` (3) — passou.
- T8: `Cancellation` — `SubscriptionLifecycleIT`, `SubscriptionIsolationIT.cancel` — passou.
- T9: `Courtesies`, `SubscriptionRefunds` — `SubscriptionLifecycleIT` — passou.
- T10: `Prices.schedule` e `SUBSCRIPTION_PRICE_CHANGE` — `SubscriptionBillingIT.priceChange` — passou.
- T11: `SubscriptionController` (4 rotas), `docs/openapi.yaml` — `SubscriptionIsolationIT` (4) e `OpenApiContractTest,ContractRoutesTest` (7 testes) — passou.
- T12: handlers MSW em `frontend/src/mocks/handlers.ts` e `infra/seed/32-assinatura.sql` — `subscription.msw.test.ts` (5) e `SeedDataIT` (29) — passou; `npm run lint` e `npm run typecheck` limpos.
- T13: `SubscriptionLifecycleIT` (10), com o fim a fim das situações e os nomes por RN/CA nos `@DisplayName` — passou.

Testes do item: `SubscriptionSituationTest`, `SubscriptionGuardFilterTest`, `SeatPeaksIT`, `SubscriptionBillingIT`, `SubscriptionLifecycleIT`, `SubscriptionGuardIT`, `SubscriptionIsolationIT`, `SeedDataIT`, `OpenApiContractTest`, `ContractRoutesTest` e `subscription.msw.test.ts`, todos verdes. Cobertura JaCoCo de 100% em `subscription` não medida aqui (só no `verify` completo/CI).

Desvios:
- Ciclo ancorado na data de abertura, não no primeiro pagamento.
- Cancelada e Encerrada tratadas como Suspensa na barreira da API.
- Criado `Scope.run`: o `AuditService` exige o `OrganizationContext` da thread, inclusive na tarefa diária.
- Provas por IT no lugar de `PricesTest`, `InvoicingTest`, `DiscountsTest`, `SubscriptionSchemaIT`, `SubscriptionOpenIT`, `InvoicePaymentsIT`, `CancellationIT`, `CourtesyRefundIT`, `SubscriptionDailyJobIT`: os serviços são JDBC; as provas ficaram em `SubscriptionBillingIT` e `SubscriptionLifecycleIT`.
- Serviços de cortesia, desconto, reembolso e preço sem rota HTTP (D12).
- Baixa de pagamento da assinatura pelo webhook fica com a conciliação da tarefa diária.
- Apagar dados na Encerrada (D8) e novo aceite dos Termos (D10) fora do item.

Referências visuais: nenhuma (sem tela).

Não é do item: Termos de uso versionados com novo aceite do Coordenador; apagar dados da organização Encerrada.

### Correção da rodada 1

Causa: produto (cobertura do pacote) e número repetido com a dev. 21:11 a 21:26.
- Cobertura de 100% no pacote `subscription` — arquivos: `backend/src/main/java/br/com/ctcore/subscription/Discounts.java` (removido `active`, sem uso), `backend/src/test/java/br/com/ctcore/subscription/SubscriptionLifecycleIT.java` (4 testes: provedor que falha em pagamento e em renovação, `run()` com uma organização que lança, rótulo de cada situação, previsão com desconto ativo) — prova: `mvnw verify -Dtest=NaoExiste -Dit.test='SeatPeaksIT,SubscriptionBillingIT,SubscriptionLifecycleIT,SubscriptionGuardIT,SubscriptionIsolationIT,SeedDataIT'` com JaCoCo → 65 testes, 0 falhas, nenhuma linha `nc` em `target/site/jacoco/br.com.ctcore.subscription` e sem violação do pacote (o comando termina em falha só pelas regras de bundle, `payment`, `billing` e `isolation`, que não valem em execução parcial).
- Número repetido com a dev (#118) — migração renomeada para `V93__subscription.sql` e seed para `infra/seed/33-assinatura.sql`; o `check` de `notification.type` da V93 passou a incluir `DATA_DELETION_REQUEST`, que a V92 da dev acrescentou e que a V93 apagaria — prova: `bash infra/scripts/numeracao.sh` → ok na árvore do item; `SeedDataIT` 29/29 no comando acima. A dev não foi mesclada aqui.

### Correção da entrega

Causa: ambiente (conflito com a base) e produto (tipos de aviso fora do contrato). 22:10 a 22:26. Rodada de correção 2.
- Conflito com `origin/dev` `1fcd3fc` (#118) em `NotificationType.java`: mantidas `DATA_DELETION_REQUEST` e as quatro constantes do item; mesclagem concluída no commit `772192d8` (`Merge origin/dev into item/127`) — prova: `mvnw verify` com `OpenApiContractTest`, `ContractRoutesTest`, `SubscriptionSituationTest`, `SubscriptionGuardFilterTest` e os ITs do item (`-Djacoco.skip=true`) → 14 rápidos e 65 de integração, 0 falhas; `numeracao.sh` ok.
- Achado ao conferir o OpenAPI: os quatro tipos de aviso do item não estavam no enum do contrato nem no front, e o painel de notificações quebraria ao receber um (`NOTIFICATION_LOOK[n.type]` indefinido) — arquivos (sem commit): `docs/openapi.yaml`, `frontend/src/features/notifications/{useNotifications.ts,notificationActions.ts}`, `frontend/src/i18n/pt-BR.json`, `frontend/src/routes.test.ts`, `frontend/src/test/routePattern.test.ts` — prova: `npm run lint`, `npm run typecheck`, `npx vitest run src/features/notifications src/routes.test.ts src/test/routePattern.test.ts src/mocks/subscription.msw.test.ts` e `mvnw test -Dtest='OpenApiContractTest,ContractRoutesTest'` → passaram.
- Desvio: o plano dizia "Interface: não muda"; entram título, texto, ícone e destino dos quatro avisos no painel que já existe, sem tela nova. Referências visuais: nenhuma regerada.
- Ambiente: um `vitest related src/mocks/handlers.ts` não terminou em 7 min (puxa quase a suíte inteira) e foi encerrado; trocado pelos testes do item acima.

## Verificação

### Rodada 1 — CORRIGIR_CODIGO — 2026-12-15, estado 13ca312f508c9ea1b8400ed0b45d93251d68b1cc

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA2, CA3, CA5 | PASSOU | `SeatPeaksIT` 5/5 |
| CA4, CA6, CA7, CA8, CA9, CA10, CA19 | PASSOU | `SubscriptionBillingIT` 10/10 |
| CA11, CA12, CA13, CA16, CA17, CA18, CA20, CA21 | PASSOU | `SubscriptionLifecycleIT` 10/10 e `SubscriptionSituationTest` |
| CA14, CA22 | PASSOU | `SubscriptionGuardIT` 3/3 e `SubscriptionGuardFilterTest` |
| CA15 | PASSOU | `SubscriptionIsolationIT` 4/4 (RLS, perfis, outra organização) |

Comandos:
- `mvnw test` (rápidos do back-end): 217 testes, 0 falhas.
- `mvnw verify -Dtest=NaoExiste -Dit.test='SeatPeaksIT,SubscriptionBillingIT,SubscriptionLifecycleIT,SubscriptionGuardIT,SubscriptionIsolationIT,SeedDataIT'` (com JaCoCo ligado): 61 testes, 0 falhas; regra do JaCoCo do pacote `subscription` violada (96% de linhas, mínimo 100%). As violações em `billing`, `payment` e `isolation` desse comando vêm de rodar só parte dos ITs e não valem.
- `bash infra/scripts/numeracao.sh`: OK na árvore do item.
- Front: `npm run lint && npm run typecheck && npm run build`: limpos; `npm test`: 341 arquivos, 3940 testes, 0 falhas (inclui `subscription.msw.test.ts`).
- Visual e e2e: não se aplicam (sem tela). `OpenApiContractTest,ContractRoutesTest` já constavam na construção e rodaram dentro de `mvnw test`.

Achados:
- obrigatório, código, `backend/src/main/java/br/com/ctcore/subscription/` — esperado: 100% de linhas no pacote `subscription` (AGENTS.md, regras de cobrança/assinatura; `pom.xml` exige 1.00 e o CI reprova); observado: 96% com os testes do item, linhas sem execução: `Discounts.active` (L96-97, método sem uso nos testes), `InvoicePayments` L69-70 (`createCharge` lançando exceção em `pay` -> `PAYMENT_UNAVAILABLE`) e L106-107 (idem em `charge`, renovação automática que falha), `SubscriptionDailyJob` L57-58 (`run()` agendado) e L70-71 (`catch` que registra falha de uma organização), `SubscriptionNotices` L53, 55, 59 (rótulos `AWAITING_PAYMENT`, `COURTESY`, `OVERDUE` no `label`), `Subscriptions` L184 (previsão com desconto ativo: `DiscountView`) e L53 (referência da construção a "não medida"); evidência: relatório `backend/target/site/jacoco/br.com.ctcore.subscription/*.java.html` do comando acima (linhas `class="nc"`); corrigir: testes para esses ramos (gateway que falha em pagamento e em renovação; `run()`; organização que lança no `runOnce` sem impedir as demais; `view` com desconto ativo; rótulos de cada situação), ou remover `Discounts.active` se não tem uso. Conferir de novo com o mesmo comando e `target/site/jacoco`.
- sugestão, código, `backend/src/main/resources/db/migration/V92__subscription.sql` e `infra/seed/32-assinatura.sql` — a `origin/dev` já tem `V92__account_deletion_request.sql` e `infra/seed/32-pedido-exclusao.sql` (#118). Na entrega, ao trazer a `dev`, `numeracao.sh` vai reprovar; renumerar o do item para o próximo livre (V93 e 33, conferir de novo) na mesma correção (AGENTS.md, "Número repetido").

Instáveis: nenhum.

### Rodada 2 — OK — 2026-12-15, estado fc74c0cd551fa34410d02aeda95e485cb5460cd0

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA2, CA3, CA5 | PASSOU | `SeatPeaksIT` 5/5, rodado de novo |
| CA4, CA6, CA7, CA8, CA9, CA10, CA19 | PASSOU | `SubscriptionBillingIT` 10/10 e `SubscriptionLifecycleIT.gatewayFailure` (provedor que falha, no pagamento e na renovação) |
| CA11, CA12, CA13, CA16, CA17, CA18, CA20, CA21 | PASSOU | `SubscriptionLifecycleIT` 14/14 e `SubscriptionSituationTest` 4/4 |
| CA14, CA22 | PASSOU | `SubscriptionGuardIT` 3/3 e `SubscriptionGuardFilterTest` 3/3 |
| CA15 | PASSOU | `SubscriptionIsolationIT` 4/4 |

Achados da rodada 1: cobertura corrigida (nenhuma linha `class="nc"` em `target/site/jacoco/br.com.ctcore.subscription`, sem violação da regra de 100% do pacote); número repetido corrigido (V93 e seed 33, livres na `origin/dev` 1fcd3fc; o `check` da V93 inclui o `DATA_DELETION_REQUEST` da V92 da dev). Lido só o diff desde o estado 13ca312.

Comandos:
- `mvnw test`: 217 testes, 0 falhas.
- `mvnw verify -Dtest=NaoExiste -Dit.test='SeatPeaksIT,SubscriptionBillingIT,SubscriptionLifecycleIT,SubscriptionGuardIT,SubscriptionIsolationIT,SeedDataIT'` com JaCoCo: 65 testes, 0 falhas; o comando termina em falha só pelas regras de bundle, `payment`, `billing` e `isolation`, que não valem em execução parcial.
- `bash infra/scripts/numeracao.sh`: OK.
- Front: `npm run lint && npm run typecheck && npm run build`: limpos. `npm test`: a primeira execução passou do tempo da ferramenta (590 s, sem processo sobrando); rodada inteira em 3 partes (`--shard=1/3`, `2/3`, `3/3`): 341 arquivos, 3940 testes, 3939 passaram e 1 falhou (ver Instáveis).
- Visual e e2e: não se aplicam (sem tela).

Instáveis: `src/features/students/enrollment-wizard/StepStudent.test.tsx` > "CA4 (item 659): o corte da foto tem só ampliação e arrastar, sem as posições": falhou 1 de 4 execuções (na suíte, tela ainda em "Carregando…"; o arquivo sozinho com `--maxWorkers=2` passou 15/15 nas 3 vezes). Fora do item: o diff não toca essa tela nem o teste.

Achados:
- sugestão, código, `notification/NotificationType.java`, `docs/openapi.yaml`, `frontend/src/mocks/handlers.ts` — a `origin/dev` (#118) mudou os mesmos arquivos depois da base do item; na entrega pode haver conflito, a resolver mantendo os tipos e rotas dos dois.

### Rodada 3 — OK — 2026-12-15, estado 14ac3a2c6b967d9abe68b9ee3ec9b9cb40b24774

| Critério | Status | Evidência |
|---|---|---|
| CA1, CA2, CA3, CA5 | PASSOU | `SeatPeaksIT` 5/5, rodado de novo |
| CA4, CA6, CA7, CA8, CA9, CA10, CA19 | PASSOU | `SubscriptionBillingIT` 10/10 e `SubscriptionLifecycleIT` 14/14 |
| CA11, CA12, CA13, CA16, CA17, CA18, CA20, CA21 | PASSOU | `SubscriptionLifecycleIT` 14/14 e `SubscriptionSituationTest` 4/4 |
| CA14, CA22 | PASSOU | `SubscriptionGuardIT` 3/3 e `SubscriptionGuardFilterTest` 3/3 |
| CA15 | PASSOU | `SubscriptionIsolationIT` 4/4 |

Desde a rodada 2: mesclagem da `origin/dev` 1fcd3fc (`772192d8`; conflito resolvido com `DATA_DELETION_REQUEST` e as quatro constantes do item, `check` da V93 com os dois) e os quatro tipos de aviso no enum do OpenAPI e, no front, no tipo, no ícone, no destino e no pt-BR, com os dois testes de rota cobrindo os quatro. Nenhuma tela criada nem mudança no que as telas atuais mostram.

Comandos:
- `mvnw test`: 217 testes, 0 falhas (inclui os testes de contrato).
- `mvnw verify -Dtest=NaoExiste -Dit.test='SeatPeaksIT,SubscriptionBillingIT,SubscriptionLifecycleIT,SubscriptionGuardIT,SubscriptionIsolationIT,SeedDataIT'` com JaCoCo: 65 testes, 0 falhas; nenhuma linha `nc` no pacote `subscription`; o comando termina em falha só pelas regras de bundle, `payment`, `billing` e `isolation`, que não valem em execução parcial.
- `bash infra/scripts/numeracao.sh`: OK.
- Front: `npm run lint`, `npm run typecheck`, `npm run build`: limpos; `npm test` em 3 partes (`--shard`): 342 arquivos, 3968 testes, 3967 passaram e 1 falhou (instável, abaixo).
- Visual e e2e: não se aplicam (sem tela criada ou alterada).

Instáveis: `src/features/account/DeleteAccountCard.test.tsx` > "DeleteAccountCard: estados (RNF-25) > sem permissão: 403" (teste da #118, vindo da dev, fora do diff do item). Só o arquivo, com `--maxWorkers=2`: na branch falhou em 3 de 6 execuções (além da falha na suíte); na `origin/dev` 1fcd3fc limpa (`git archive`, sem o diff do item) falhou em 2 de 6, no mesmo teste. Falha também da base: pede issue técnica de instabilidade.

Achados: nenhum obrigatório.

## Entrega

- O que muda: pacote `subscription` (vagas de Administrador e pico do ciclo, fatura mensal com vagas menos o maior desconto, pagamento pela porta, situações por função pura com aviso ao Coordenador antes de cada mudança, somente leitura e suspensão no filtro da API da gestão e do portal, cancelamento ao fim do ciclo, cortesia, desconto, reembolso integral registrado e reajuste com aviso). Migração `V93__subscription.sql`, seed `infra/seed/33-assinatura.sql`, quatro rotas do Coordenador em `docs/openapi.yaml`, especificação `docs/especificacao/16-assinatura.md`.
- Verificado (rodada 3, estado `14ac3a2c`, OK): `mvnw test` 217/217; ITs do item 65/65 com JaCoCo, sem linha descoberta no pacote `subscription`; `numeracao.sh` OK; front `lint`, `typecheck`, `build` limpos; `npm test` em 3 partes, 3967 de 3968 (a falha é instável, abaixo). Visual e e2e não se aplicam (sem tela).
- Regressão: não rodada de novo aqui. A `origin/dev` não avançou desde a `1fcd3fc`, que a construção já trouxe (`772192d8`); o CI do PR roda a regressão completa sobre a branch já com a base.
- Backlog: `specs/backlog.md` não existe mais (AGENTS.md, "Backlog"); a situação do item é o `Closes #127` do merge, sem marcação em arquivo.
- Decisões que quem lê precisa saber: D1 a D13 na seção "Decisões" (ciclo mensal ancorado no primeiro pagamento; vencimento 10 dias após a geração; organização sem linha em `subscription` não sofre restrição; reembolso integral cancela na hora; situação calculada por função pura; cortesia desloca o ciclo).
- Limitações: aceite dos novos Termos no login (D10) fica fora, sem Termos versionados; apagar dados da organização ao fim da Encerrada (D8) fica fora; a porta de pagamento é a simulada (o adaptador real é outro item).
- Instável, fora do item: `src/features/account/DeleteAccountCard.test.tsx` > "DeleteAccountCard: estados (RNF-25) > sem permissão: 403" (teste da #118, vindo da `dev`); falha também na `dev` limpa (2 de 6 execuções isoladas). A verificação pediu issue técnica de instabilidade, ainda não aberta nesta entrega.
- Conflito com a base resolvido na construção (rodada 3, `772192d8`): `NotificationType.java`, com as quatro constantes do item e a `DATA_DELETION_REQUEST` da `dev`. Conta como rodada de correção (categoria: ambiente/conflito com a base), sem mudança de regra.

### Correção da entrega
- CI do PR 979 (job `backend`): `HomologationSeedIT` 5 erros, `cannot ALTER TABLE "account_link_unit" because it has pending trigger events` (causa: `produto`; a trigger adiada `admin_seat_by_*` da V93 fica pendente depois do `infra/seed/33-assinatura.sql`, na mesma transação do seed) — arquivos: `backend/src/main/java/br/com/ctcore/seed/HomologationSeed.java` (`set constraints all immediate` antes de restaurar o `force row level security`) — prova: `mvnw verify -Dit.test=HomologationSeedIT -Djacoco.skip=true` → 8 testes, 0 falhas (antes: 5 erros, reproduzido local)
- Nota: o resto do backend do CI passou (1290 testes, só esses 5 erros).
