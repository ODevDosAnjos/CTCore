# 1191 — Painel da plataforma: último acesso, cancelamentos e alertas

Origem: issue #1191 (épico #1170). Branch: `item/1191-painel-plataforma`.
Tempos: especificar não medido · construir não medido · verificar — · entregar —

Caminhos curtos são de `backend/src/main/java/br/com/ctcore/`. Migração: V146.

## 1. Objetivo

O Dono da plataforma vê quem usa o sistema, quem cancelou e só os alertas que ainda pedem algo.

Fora do escopo: `account.last_access_at` (listas de Administradores, Professores e Equipe), que continua gravado só no login; botão de dispensar alerta; receita, funil, alunos ativos, fila de e-mails e erros por hora, conferidos e sem mudança; selo "Em risco" de academia já cancelada (ver Riscos).

## 2. Requisitos

- R1: toda entrada grava o último acesso do vínculo que ficou ativo; o uso de sessão aberta também, no máximo a cada 15 minutos, sem esperar trava.
- R2: academia sem registro mostra "Sem registro". A migração preenche só o que dá para provar.
- R3: cancelamento conta uma vez, no mês em que aconteceu, venha do Coordenador, da plataforma, do reembolso ou da dívida.
- R4: o alerta de pagamento sai quando o pagamento é processado ou o caso fecha, e o mesmo fato não volta depois de decidido.
- R5: "Falhas de webhook hoje" conta os avisos que falharam hoje; a métrica `ctcore.webhook.failures` conta todos.
- R6: o número de divergências e a lista de alertas saem do mesmo conjunto; uma linha por academia e tipo.
- R7: nada de aluno no painel (RN-PNL-01).

## 3. Critérios de aceite

Último acesso (`identity/LinkLastAccessIT`, novo, de `AuthBase`, pela API; ninguém grava a coluna à mão):
- CA1: dado Coordenador com um vínculo só, quando entra com a senha, então o vínculo tem a hora do login, `activeOrganizations7d` é 1 e a lista do painel mostra a data.
- CA2: o mesmo pelo código de duas etapas, pela senha nova e pelo aceite de convite. Senha certa sem o código não grava.
- CA3: com dois vínculos ativos, entrar não grava nenhum; escolher ou trocar grava só o escolhido.
- CA4: sessão aberta usada 14 min depois não regrava; 16 min depois, grava. Vencida, encerrada ou de vínculo encerrado, não grava. A data nunca anda para trás.
- CA5: com a linha do vínculo travada por outra transação, login, troca e pedido comum respondem sem esperar; o uso seguinte grava.
- CA6: acesso de Aluno ou Responsável grava o vínculo dele e não conta como gestão. Sessão da plataforma, sem vínculo, não grava nada.
- CA7: `PlatformPanelMigrationIT` (dono sem `BYPASSRLS`, molde `AdminSeatActiveUnitMigrationIT`): os casos da 4.2, e a RLS forçada volta.

Números e alertas:
- CA8: `PlatformOverviewIT`: pedido do Coordenador em 12/12 conta em dezembro. Se a plataforma cancela em janeiro, continua só em dezembro. Dívida conta no 121º dia do vencimento. 31/12 às 23h30 de Brasília é dezembro.
- CA9: `PaymentAlertsIT` (novo, de `PaymentOnlineBase`): o aviso falha e abre o alerta; a repetição do aviso, ou a conciliação da madrugada mesmo dias depois, processa e o alerta sai.
- CA10: divergência com caso aberto fica; fechado o último caso da tentativa, à mão ou pelo provedor, sai. Com dois casos, só no segundo.
- CA11: valor diferente, caso fechado à mão, conciliação roda de novo: nenhum alerta novo.
- CA12: divergência sem caso sai quando a consulta seguinte volta a bater.
- CA13: dois avisos que falham na mesma tentativa: número 2, uma linha de alerta, métrica +2. Falha de fatura conta no número e na métrica; de cadastro, só na métrica. Corpo inválido e id desconhecido não contam.
- CA14: fatura paga em dobro soma 1 em "divergências" e aparece uma vez na lista, junto com as outras da mesma academia.
- CA15: `PlatformAlertsIT.noPersonalData` continua valendo; perfil da academia: 403.
- CA16 (tela): "Sem registro" na lista, na ficha e na tabela de pessoas.
- CA17: fumaça: a exceção #1191 vira `expect` direto.

## 4. Plano técnico

### 4.1 Último acesso

Causa: `identity/SessionService.java:103-127` (`createAfterCode`) escolhe o vínculo único e grava só `account.last_access_at`. O único `update account_link` está em `selectLink` (:261). `authenticate` renova só `account_session`.

Solução: um método privado em `SessionService`, a única classe por onde passam todas as entradas (`AuthService.open` → `create`/`createAfterCode`), a troca de vínculo e cada pedido com sessão:

```java
/** RF-ACE-07: at most one write per interval, and never waits for a lock: whoever holds the link row is not delayed and does not delay the login. */
private void touchLink(UUID accountId, UUID linkId, OffsetDateTime now, Duration every)
// update account_link set last_access_at = :now where id = (select id from account_link where id = :l and account_id = :a and status = 'ACTIVE'
//   and (last_access_at is null or last_access_at <= :before) for no key update skip locked)     -- before = now - every
```

| Chamada | `every` | Lugar |
| --- | --- | --- |
| `createAfterCode` | zero | fim da transação, se `active != null` |
| `selectLink` | zero | no lugar do `update` de hoje, depois de `replaceManagement` |
| `authenticate` | 15 min (`LINK_ACCESS_EVERY`) | **dentro do `if` de `WRITE_EVERY`**, depois do `update account_session`, se há vínculo ativo |

- Sempre por último e com `skip locked`: não espera e não cria impasse com quem trava vínculo e encerra sessão.
- Custo: por sessão em uso, uma consulta por minuto e uma escrita a cada 15 min. Sem índice na coluna.
- Convite: com um vínculo só, grava no aceite; quem já tinha outro cai em "escolher vínculo".
- Nada muda na RLS: o escopo da conta já alcança o próprio vínculo. Sem auditoria, como hoje.
- Descartados: usar `account.last_access_at` no painel (a conta pode ser de várias academias, e o acesso a uma contaria nas outras); gravar em `AuthService.open` (não vê a troca nem a sessão aberta); tarefa agendada a partir de `account_session` (a linha some ao sair).

**Com a #1198:** ela faz a consulta automática (sino, moldura do portal, volta do pagamento) não renovar a sessão. Como `touchLink` fica dentro do mesmo `if`, a consulta que não renova também não conta como acesso, sem segunda lista de rotas. As duas mudam `authenticate`: ao juntar, manter a chamada dentro da condição dela. Até ela entrar, aba esquecida aberta conta como acesso. `last_access_at` nunca decide vencimento.

### 4.2 V146, dados

Fontes verdadeiras, a maior delas e nunca menor que a atual, só para vínculo `ACTIVE`:
1. `max(account_session.last_used_at)` das sessões com `active_link_id` = o vínculo, inclusive as encerradas;
2. `account.last_access_at`, se a conta tem **um único vínculo ao todo** (de qualquer situação) e a data não é anterior a `starts_on`: o login só pode ter sido nele.

O resto fica nulo. Conta com outro vínculo, mesmo encerrado, só tem a fonte 1. `no force row level security` em `account_link` e de volta, como na V142. `admin_seat_by_link` só dispara com `role` ou `status`.

Sem registro, o risco continua contando da data de entrada, como o contrato já diz.

### 4.3 V146, funções

`create or replace` com as mesmas assinaturas, o que mantém as permissões. Partir da V96 (`platform_revenue`, `platform_health`) e da **V127** (`platform_alerts`, a versão que vale).

- `platform_revenue`, cancelamentos: `least(canceled_at, cancel_requested_at)` em data de Brasília (`least` ignora nulo). Se as duas são nulas e a situação é `CANCELED` ou `CLOSED`, vale o vencimento aberto mais antigo + 121 dias, a conta de `SubscriptionSituation.canceledOn`. Não usar `status_changed_at`: muda de novo em Encerrada.
- `platform_health`: falhas = `payment_notice` com `result = 'FAILED'` e `received_at` no dia. Divergências = `payment_alert` abertas + `provider_payment` com `duplicate` e `APPROVED`.
- `platform_alerts`: `DIVERGENCE` das duas fontes agrupada por academia (cadastro ainda sem academia: por `signup.id`). `REFUND_REPEAT`: uma linha por academia, com o reembolso mais recente.

### 4.4 Números do painel

Mês e dia são os de Brasília; "7 dias", "30 dias" e "48 horas" são instantes corridos.

| Número | Definição | Fonte | Teste |
| --- | --- | --- | --- |
| Receita prevista e variação | faturas que vencem no mês, menos reembolsadas | `subscription_invoice.due_date` | `PlatformOverviewIT.revenue` |
| Pagantes | Ativa, Em atraso, Somente leitura, Cancelamento agendado, agora | `subscription.status` | idem |
| Cadastros | academias criadas no mês | `organization.joined_at` | idem |
| **Cancelamentos** | academias cujo primeiro cancelamento foi no mês | 4.3 | CA8 |
| Funil, 30 dias | aberturas, cliques, cadastros, primeira fatura paga | `funnel_event`, `organization`, `subscription_invoice` | `funnel` |
| **Organizações ativas, 7 dias** | ao menos um Coordenador, Administrador ou Professor ativo usou | `account_link.last_access_at` | CA1, `usage` |
| Alunos ativos | alunos distintos com modalidade ativa; só a contagem | `enrollment_modality` | `usage` |
| Cobranças pagas no mês | cobranças com pagamento confirmado | `payment.paid_at` | `usage` |
| Erros por hora | respostas 5xx desde a subida ÷ horas no ar | memória | `OperationalMetricsTest` |
| Fila de e-mails | pendentes agora | `email_message` | `health` |
| **Falhas de webhook hoje** | avisos que falharam hoje, cada tentativa | `payment_notice` | CA13 |
| **Divergências abertas** | alertas abertos + pagamento em dobro à plataforma | 4.3 | CA14 |
| **Último acesso da gestão** (lista) | o mais recente entre Coordenador e Administradores ativos; Professor não entra | `account_link.last_access_at` | CA1 |
| Sem acesso há 14 dias | último acesso, ou entrada, há mais de 14 × 24 h | idem | `PlatformOrganizationsRiskIT` |

### 4.5 Alertas

| Alerta | Dispara | Some |
| --- | --- | --- |
| Reembolso repetido | cadastro de até 30 dias que repete documento, telefone ou pagador | 30 dias após a entrada |
| Troca de vagas | 6 mudanças em 48 h | quando a janela tem menos de 6 |
| Falha de webhook | processar o aviso de uma cobrança deu erro | a mesma tentativa é processada, ou o último caso dela fecha |
| Divergência | valor, situação ou cobrança não batem | o último caso fecha; sem caso, quando a consulta volta a bater |
| Divergência (plataforma) | fatura paga em dobro | o provedor devolve (já é assim) |

Causa: `payment/PaymentConfirmations.java:398` só resolve `DISPUTE`.

`PaymentConfirmations`:
- `one` e `settle` anotam a divergência numa lista da rodada, em vez de chamar `alert`. Valor diferente só é divergência com o pagamento `PENDING`, `APPROVED` ou `DISPUTED`: recusado, vencido ou devolvido não deixa nada a resolver.
- No fim de `within`, na mesma transação e com a tentativa travada:
  1. resolve `WEBHOOK_FAILURE`: a consulta e a gravação deram certo;
  2. `open` = há caso `OPEN` da tentativa; `decided` = há casos e nenhum aberto. Divergiu e não `decided`: `alert`. Senão, se não `open`: resolve `DIVERGENCE`.
- `decided` é o que impede a repetição: valor diferente diverge em toda consulta, e sem isso o alerta voltaria na madrugada seguinte ao fechamento.
- `resolveDispute` vira `static void resolveAlerts(JdbcClient, UUID attempt, OffsetDateTime now, String... kinds)`.

`PaymentCases.resolve`: ler também `attempt_id`; depois de fechar, sem outro caso aberto na tentativa, resolve `DIVERGENCE` e `WEBHOOK_FAILURE`. Contestação não: quem decide é o banco.

`PaymentReconciliation.runNightly`: incluir a tentativa com alerta `WEBHOOK_FAILURE` ou `DIVERGENCE` aberto, de qualquer idade (`exists`, pelo índice `payment_alert_open_once`). Hoje, falha no aviso de uma devolução tardia nunca é consultada de novo: o alerta ficaria para sempre e o estorno também não entraria. **Isso limpa sozinho os alertas antigos na primeira madrugada, sem mexer neles na migração.**

`PaymentNotices.receive`: recebe `OperationalMetrics`; toda `RuntimeException` do processamento, inclusive da consulta ao provedor, chama `webhookFailed()` uma vez e segue. Ficam fora a validação do corpo e os `NoSuchElementException`/`IllegalArgumentException` já tratados como id desconhecido. A falha de `INVOICE` passa a gravar `FAILED` em `payment_notice`, em transação nova, como a de cobrança.

### 4.6 Tela, contrato, especificação

- `PlatformOrganizationsPage.tsx:80` e `PlatformOrganizationPage.tsx:63,98`: nulo vira `t("platform.organizations.noAccessRecord")` = "Sem registro" (chave nova). Os outros "—" ficam. Mock: nada muda, "Nova Academia" já tem nulo.
- `docs/openapi.yaml`: só descrições: `lastAccessAt` do vínculo (:7165, hoje "grava ao escolher o vínculo"), cancelamentos, falhas, divergências e quando cada alerta sai.
- `02-contas-e-acesso.md`, RF-ACE-07: "Atualizar o último acesso da conta a cada login. O do vínculo é atualizado ao entrar por ele, ao trocar para ele e durante o uso, no máximo a cada 15 minutos."
- `17-painel-da-plataforma.md`: RF-PNL-01, definição de cancelamentos e de organização ativa; RF-PNL-02, "Sem registro" e quem conta como gestão; RN-PNL-05, a coluna "Some".
- `backend/README.md:138`: a métrica passa a contar.
- `fluxos.fumaca.ts`: `expect(...).toBe(true)`. O import de `excecao` só sai se a exceção da #1198 já tiver saído.

### 4.7 Quem mais usa e testes que mudam

- `account_link.last_access_at` também aparece em "Escolher vínculo" (`ChooseLinkPage`): passa a mostrar o último uso, até 15 min atrás, e não a última escolha.
- `PlatformOverviewIT.health` grava `payment_alert` para contar falhas: passa a gravar `payment_notice`.
- `PlatformBase.member` e os ITs de risco gravam a coluna à mão porque precisam de datas antigas: ficam (D3 da #1194). CA1 é a prova com login de verdade.
- `AuthRoutesIT.linkUnitNamesAndLastAccess` (dois vínculos), `PaymentConfirmationsIT`, `PaymentWebhookIT.failure` e `PaymentDisputeIT`: lidos, continuam valendo.
- `PlatformOrganizationsPage.test` conta mais de três "—" na linha da Nova Academia: continua, com um a menos.

A gerar no PR final: `plataforma-organizacoes`; conferir `plataforma-organizacao` (só muda se houver pessoa sem acesso no mock).

## 5. Tarefas

- [x] T1, etapa 1: V146 inteira, `SessionService`; `LinkLastAccessIT`, `PlatformPanelMigrationIT` (CA1 a CA7).
- [x] T2, etapa 1: telas, textos, fumaça, RF-ACE-07 (CA16, CA17).
- [x] T3, etapa 2: `PaymentConfirmations`, `PaymentCases`, `PaymentReconciliation`, `PaymentNotices`; `PaymentAlertsIT` (CA9 a CA13).
- [x] T4, etapa 2: `PlatformOverviewIT`, `PlatformAlertsIT` (CA8, CA13 a CA15), OpenAPI, arquivo 17, README.
- [x] T5: releitura do diff, `test-compile`, `lint`, `typecheck`, `numeracao.sh`, gitleaks. Testes: "não executado; roda no PR final".

## 6. Decisões (👁 muda o que a pessoa vê)

- **D1 👁.** O uso da sessão aberta conta como acesso, a cada 15 min. Só no login, a academia que fica dias na mesma sessão pareceria parada. A tela mostra o dia, então 15 min bastam.
- **D2 👁.** Sem dado: "Sem registro", não "Nunca entrou", que afirmaria o que não se sabe.
- **D3.** A migração preenche só com sessão do próprio vínculo ou login de conta de vínculo único.
- **D4 👁.** Cancelamento conta no mês do pedido, não no do fim do acesso, e uma vez só. Alternativa: contar no fim do ciclo. Motivo: é quando a academia decidiu sair.
- **D5 👁.** Cancelada por dívida também conta: a RF-PNL-01 fala em perda de clientes. Se ela paga e volta, deixa de contar.
- **D6 👁.** "Falhas de webhook hoje" conta cada aviso que falhou, não tentativas com alerta novo. Hoje, falha repetida de um alerta aberto ontem mostra 0.
- **D7 👁.** Alerta sem botão de dispensar: some pelo fato.
- **D8 👁.** Divergência decidida pela gestão não volta, mesmo que o provedor continue diferente.
- **D9 👁.** Uma linha por academia e tipo; o número de divergências inclui o pagamento em dobro à plataforma.
- **D10.** Falha de aviso de cadastro só vai para a métrica e o log: ainda não há academia para guardar o aviso.

## Construção

Feito como no plano, com um desvio, achado na releitura da conciliação:

- **Pagamento já decidido à mão não é consultado por causa do alerta.** Um pagamento que nunca foi gravado, com o caso já fechado como devolvido ou crédito, levaria baixa e recibo na consulta da madrugada, porque no provedor ele continua aprovado. A madrugada deixa essas tentativas de fora, e o alerta delas sai ao fechar o último caso. Os alertas antigos nessa situação são fechados pela V146, e não pela primeira madrugada. Os demais continuam como no plano.

### Provas

`test-compile`, `lint`, `typecheck` e `numeracao.sh` passaram uma vez, com as duas etapas juntas, antes dos commits; o gitleaks passou em cada commit. A etapa 1 sozinha não foi compilada. **Nenhum teste foi executado, nem antes nem depois do código; rodam no PR final.**

| Tarefa | Teste escrito, não executado |
| --- | --- |
| T1: último acesso (CA1 a CA6) | `LinkLastAccessIT` (novo), sempre pelas rotas |
| T1: V146 (CA7) | `PlatformPanelMigrationIT` (novo), com dono sem `BYPASSRLS` |
| T2: telas (CA16) e fumaça (CA17) | `PlatformOrganizationsPage.test.tsx`, `PlatformOrganizationPage.test.tsx`, `fluxos.fumaca.ts` |
| T3: alertas (CA9 a CA12) | `PaymentAlertsIT` (novo); inclui o pagamento preso num alerta antigo já com baixa manual, já devolvido ou já usado como crédito |
| T3: falhas (CA13) | `PaymentAlertsIT` (cobrança e fatura), `SignupCheckoutIT` (cadastro) |
| T4: números (CA8, CA13, CA14) | `PlatformOverviewIT`, `PlatformAlertsIT` |
| CA15 | `PlatformAlertsIT.noPersonalData`, sem mudança |

Teste mudado: `PlatformOverviewIT.health` contava `payment_alert`; agora conta cada `payment_notice` que falhou e soma a fatura paga em dobro (D6 e D9).

Rodar também no PR final, por serem afetados: `AuthRoutesIT`, `PaymentConfirmationsIT`, `PaymentWebhookIT`, `PaymentDisputeIT`, `PaymentCasesIT`, `ProviderRefundIT`, `SignupDailyJobIT`, `PlatformOrganizationsRiskIT` e a fumaça.

### A gerar no PR final

- `plataforma-organizacoes`: a linha sem acesso passa a dizer "Sem registro".
- `plataforma-organizacao`: conferir; muda se a ficha do caso tiver pessoa sem acesso, como o convite pendente.

### Limitações

- Academia Cancelada ou Encerrada recebe "Em risco" por falta de acesso: a RN-PNL-04 não a exclui.
- As listas de Administradores, Professores e Equipe mostram o último login da conta, que pode ser mais antigo que o último acesso do painel.
- Na primeira madrugada, pagamento antigo com alerta aberto que nunca entrou recebe a baixa, com recibo e aviso.
- Conta de recebimento desconectada não é consultada: o alerta espera a reconexão ou o fechamento do caso.
- Dois casos da mesma tentativa fechados no mesmo instante podem deixar o alerta aberto.
- Já existia e não mudou: se o provedor repete o aviso de um pagamento nunca gravado, ou a conciliação comum o alcança, a baixa entra mesmo com o caso já fechado à mão como devolvido. `ProviderRefundIT` fixa esse comportamento para o aviso.
