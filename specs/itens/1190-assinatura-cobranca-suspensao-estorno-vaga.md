# 1190 — Assinatura: cobrança depois de cancelar, suspensão, estorno e vaga de unidade desativada

Origem: issue #1190 (épico #1170, achados PLA-06, PLA-07, PLA-09, PLA-18 e ACA-12). Branch: `item/1190-assinatura-cobranca-suspensao-estorno-vaga`, a partir de `epico/1170-correcoes`.
Tempos: especificar não registrado · construir 20 nas etapas 1 a 3; a etapa 4 e o ajuste não foram cronometrados · verificar 45, com a espera da fila (regressão 4) · entregar 3

Tamanho: cabe num PR revisável. Quatro etapas, um commit cada (seção 5). As etapas 1 a 3 não dependem da #1173; a 4 (PLA-18) começa quando ela estiver na branch do épico.
Telas que este item pode mudar: nenhuma. Só back-end, uma migração, especificação, texto do contrato e testes.
As linhas citadas são de `epico/1170-correcoes` em `462bbde3`, antes desta correção; caminhos Java relativos a `backend/src/main/java/br/com/ctcore/`.

## 1. Objetivo

- Academia sem acesso (Suspensa, Cancelada, Encerrada) não gera mensalidade nem manda aviso aos alunos.
- Quem paga depois de suspenso volta com um ciclo novo e uma fatura só, visível na hora, sem os meses sem acesso.
- O prazo de 7 dias do reembolso conta do primeiro pagamento em dinheiro, na data em que ele foi feito.
- Desativar a unidade libera a vaga paga do Administrador dela.

Fora do escopo:
- apagar os dados da Encerrada (D8 da #127) e sumir do diretório (`22`), que não existem ainda;
- data da devolução e data do provedor nas cobranças de aluno (#1173);
- textos e telas da assinatura. A janela "Desativar unidade" não passa a falar da vaga;
- e-mails de boas-vindas ao Coordenador (`OnboardingMailJob`) e avisos à equipe: não vão a alunos;
- desfazer o que já aconteceu (faturas de meses suspensos, "reembolso" de fatura zerada): não há produção.

## 2. Requisitos

- R1 (PLA-07): em Suspensa, Cancelada e Encerrada não nasce mensalidade, não sai aviso aos alunos nem aos responsáveis e ninguém é bloqueado por atraso. Nas demais situações nada muda.
- R2 (PLA-07): a volta do acesso não despeja comunicado velho nos alunos.
- R3 (PLA-06): ao voltar do período sem acesso, o ciclo recomeça nesse dia, com uma fatura só, criada na hora; os meses sem acesso não são cobrados.
- R4 (PLA-09): o prazo do reembolso conta da primeira fatura paga com valor maior que zero; fatura zerada não é estornável.
- R5 (ACA-12): vaga só conta em unidade ativa; desativar a unidade grava o novo total no registro de vagas.
- R6 (PLA-18): a fatura paga (assinatura e cadastro) guarda a data que o provedor informa, com os mesmos limites da RN-PAG-10.
- R7: especificação e contrato descrevem R1 a R6.

## 3. Critérios de aceite

"Falha hoje" quer dizer que o teste precisa falhar antes da correção. Datas no relógio móvel de `SubscriptionBase` (abre em 15/06/2026).

R1 e R2
- CA1 (**falha hoje**): dada uma academia Suspensa, Cancelada ou Encerrada com aluno ativo, quando a geração mensal roda, então não nasce cobrança; em Somente leitura, Em atraso, Cancelamento agendado e sem linha de assinatura, nasce.
- CA2 (**falha hoje**): dadas as mesmas três situações, com cobrança a vencer ainda não avisada, cobrança no dia do lembrete, cobrança na data de bloqueio, comunicado agendado vencido, aluno que fez 18 anos e pedido de portal vencido, quando cada tarefa roda, então nenhum e-mail ou SMS nasce, a modalidade segue Ativa, `notified_at`, `majority_notice_at` e `sent_at` seguem nulos e o pedido segue aberto.
- CA3 (**falha hoje**): dada uma assinatura cancelada cujo ciclo acaba em 01/08, com `subscription.status` ainda `CANCEL_SCHEDULED`, quando a geração roda às 02:00 de Brasília de 01/08 (antes da tarefa das 03:00), então não nasce a mensalidade de agosto. Em 31/07 a academia ainda está em serviço.
- CA4 (não pode regredir): dado um pagamento de aluno aprovado no provedor com a academia Suspensa, quando a conciliação roda, então a cobrança é baixada e o recibo sai.
- CA5 (**falha hoje**): dado um comunicado agendado para mais de 24 horas atrás, quando a tarefa roda, então ele não sai e continua Agendado; com 23 horas de atraso, sai.
- CA6: dada a academia que voltou, quando a geração roda, então nasce só a mensalidade do mês corrente; as dos meses suspensos não nascem.

R3
- CA7 (**falha hoje**): dada a assinatura com a fatura de 15/07 vencida em 25/07 e Suspensa desde 25/08, quando é paga em 10/10, então fica Ativa, o ciclo vai de 10/10 a 10/11, nasce **na hora** uma fatura em aberto que vence em 20/10, e as tarefas de 11/10 e 12/10 não criam outra. Hoje a de 11/10 cria a de 15/08.
- CA8 (não pode regredir): paga em 20/08 (Somente leitura), o ciclo não muda; a tarefa de 21/08 cria a fatura de 15/08 a 15/09 e nenhuma outra.
- CA9 (**falha hoje**): paga em 01/12, já Cancelada por dívida (desde 23/11), volta a Ativa com o mesmo recomeço.
- CA10 (**falha hoje**): suspensa pelo painel, sem dívida, em 01/07 e reativada em 10/10, então não nasceu fatura no período e o recomeço é em 10/10; reativada antes do fim do ciclo, nada muda; reativada com fatura em aberto, não nasce segunda fatura.
- CA11: a fatura do recomeço usa o maior número de vagas desde o início do último ciclo e gasta um só ciclo do desconto; com desconto de 100%, nasce paga e a assinatura fica Ativa.
- CA12 (**falha hoje**): em Suspensa, a previsão de `GET /subscription` traz vencimento de hoje mais 10 dias, nunca uma data passada, e o mesmo total da fatura que nasce ao pagar no mesmo dia.
- CA13: cortesia concedida a uma academia Suspensa e fatura paga antes do fim dela: não recomeça; a próxima fatura nasce no fim da cortesia.

R4
- CA14 (**falha hoje**): com cupom de 100% por 1 ciclo em 15/06 e fatura de R$ 150,00 paga em 16/07, o reembolso em 23/07 é registrado sobre a fatura de R$ 150,00; em 24/07, 409.
- CA15 (**falha hoje**): só com fatura de R$ 0,00 paga, o reembolso responde 409; fatura, situação e documento não mudam.

R5
- CA16 (**falha hoje**): dado um Administrador em duas unidades, quando uma é desativada pela rota, então as vagas de hoje caem de 2 para 1, o `admin_seat_log` ganha uma linha com 1, a lista de vagas não traz a unidade, o pico do ciclo corrente segue 2 e a fatura do ciclo seguinte àquele cobra 1.
- CA17 (**falha hoje**): dado o banco anterior com unidade já desativada e Administrador nela, quando a migração roda com dono sem `BYPASSRLS`, então o registro ganha o total certo; organização sem unidade desativada não ganha linha; RLS forçada de volta nas três tabelas.

R6
- CA18 (**falha hoje**): fatura paga no provedor em 20/06 e processada em 23/06: `paid_at` é 20/06, a volta da página e a lista mostram 20/06 e o reembolso vale até 27/06. Sem data ou com data futura, vale a hora do processamento; anterior ao link, a criação do link.
- CA19 (**falha hoje**): o mesmo na primeira fatura do cadastro; `activated_at` e o início do ciclo continuam no dia da ativação.
- CA20: especificação e contrato batem com o sistema.

## 4. Plano técnico

### 4.1 PLA-07: tarefas que atingem os alunos

**Causa.** As tarefas percorrem `active_organization_ids()` (`V25:60`), que é "tem unidade ativa" e não olha a assinatura. Fora de `subscription/`, só `trial/TrialRequests.java:60` consulta a situação.

**O que acontece em cada situação**

| Tarefa | Somente leitura | Cancelamento agendado (até o fim do ciclo pago) | Suspensa | Cancelada e Encerrada |
| --- | --- | --- | --- | --- |
| Mensalidade do mês (`ChargeGenerationJob`) | nasce | nasce, cheia | **não nasce** | **não nasce** |
| Aviso de cobrança (`ChargeNoticeJob`) | sai | sai | **não sai** | **não sai** |
| Lembretes, aviso de bloqueio e SMS (`ReminderJob`) | sai | sai | **não sai** | **não sai** |
| Bloqueio por atraso, com e-mail (`OverdueBlockJob`) | bloqueia | bloqueia | **não bloqueia** | **não bloqueia** |
| Comunicado agendado (`AnnouncementSendJob`) | sai | sai | **não sai** | **não sai** |
| Aviso de 18 anos (`MajorityNoticeJob`) | sai | sai | **não sai** | **não sai** |
| Pedidos do portal: expira e encerra (`PortalRequestJob`) | roda | roda | **não roda** | **não roda** |
| Conciliação e recibo de pagamento já feito (`PaymentReconciliation`, aviso do provedor) | roda | roda | roda | roda |
| Aulas, contas a pagar, fim de acesso de ex-aluno, limpezas e retenções | roda | roda | roda | roda |
| Fila de e-mail (`EmailRetryJob`) | roda | roda | roda (só o que já tinha nascido) | idem |
| Fatura e avisos da assinatura ao Coordenador (`SubscriptionDailyJob`) | roda | roda, sem fatura nova | roda; sem fatura nova | sem fatura nova |

"Em atraso", "Ativa", "Cortesia", "Aguardando pagamento" e organização sem linha em `subscription` seguem a primeira coluna. As cobranças já em aberto não são canceladas.

**Ao voltar**, cada tarefa retoma sozinha: a mensalidade do mês corrente nasce (nunca as anteriores: `MonthlyGeneration.plan`), o aviso de 18 anos sai, o encerramento pedido no portal é feito com a data do pedido, e quem passou do prazo é bloqueado na execução seguinte, sem carência (mesmo critério da RN-INA-02 para a conta reconectada). Só o comunicado precisa de cuidado: sem limite, um "não haverá aula amanhã" sairia meses depois.

**Solução.** Um componente novo devolve as organizações em serviço, e as sete tarefas trocam uma linha. A situação é **calculada** com a data de hoje, não lida da coluna: a geração roda às 02:00 e a coluna só muda às 03:00 (CA3), e `scheduling/DailyCatchUp` recupera as tarefas perdidas antes da de assinatura.

`subscription/OrganizationsInService.java` (novo):
```java
/** RN-ASS-27: as organizações com unidade ativa cuja assinatura não está Suspensa, Cancelada nem Encerrada. Sem assinatura, em serviço (D3 da 127). */
@Component
public class OrganizationsInService {
    // JdbcClient e OrganizationTransactions com @Lazy, Subscriptions, Clock
    public List<UUID> ids() {
        LocalDate today = Subscriptions.today(clock);
        return jdbc.sql("select active_organization_ids()").query(UUID.class).list().stream()
                .filter(org -> transactions.provision(org, () -> subscriptions.load(org, false))
                        .map(row -> !SubscriptionSituation.of(today, row.facts()).blocksAll()).orElse(true)).toList();
    }
}
```
Nas sete tarefas, `jdbc.sql("select active_organization_ids()").query(UUID.class).list()` vira `organizations.ids()`, com `OrganizationsInService organizations` no construtor: `billing/ChargeGenerationJob:41`, `billing/ChargeNoticeJob`, `billing/ReminderJob`, `deactivation/OverdueBlockJob`, `communication/AnnouncementSendJob:47`, `student/MajorityNoticeJob`, `student/PortalRequestJob` (em cada uma é a única ocorrência). `Subscriptions` não depende de nenhuma delas: sem ciclo de beans.

`communication/AnnouncementSendJob:48`: a consulta ganha `and scheduled_for > cast(:now as timestamptz) - interval '24 hours'`. O que passou disso continua Agendado; a gestão edita ou cancela. `AnnouncementSender.dispatch` não muda.

Descartadas: filtrar em `active_organization_ids()` (as tarefas de dinheiro, limpeza e assinatura precisam de todas e a regra ficaria repetida em SQL); ler `subscription.status` (CA3); gerar em silêncio na Suspensa (D2); apagar o comunicado vencido (perde texto da gestão).

### 4.2 PLA-06: recomeço do ciclo

**Causa.** `subscription/SubscriptionDailyJob.java:104-109`: `generate` abre sempre o ciclo seguinte ao último, mesmo já passado, e com fatura em aberto não abre nenhum. Ao quitar, saem os atrasados, um por dia.

**Até onde vai o defeito.** A fatura vence 10 dias depois do início do ciclo; Somente leitura termina 40 dias depois dele, então ali só um ciclo novo começou, e nele o portal e as cobranças funcionaram: continua cobrado (CA8). Da Suspensa em diante é que se acumulam meses sem serviço.

**Solução.** O recomeço fica num único ponto, `Subscriptions.refresh`, por onde passam pagar, reativar, conceder cortesia e a tarefa diária.

`subscription/Subscriptions.java`:
```java
/** D2 da 127: abre o ciclo que começa em {@code start}, com a fatura dele e o pico desde o início do ciclo anterior. */
void openCycle(UUID org, Row row, LocalDate start, int anchorDay, LocalDate today) {
    LocalDate end = nextEnd(start, anchorDay);
    Invoicing.Created created = invoicing.create(org, start, end, today, seats.peak(org, row.cycleStart(), start));
    // update subscription set cycle_start = start, cycle_end = end, cycle_anchor_day = anchorDay
    // auditoria subscription.invoice_generated, igual à de hoje
    // if (created.paid()) invoicePaid(org, created.id(), "FREE", SYSTEM, null)
}
```
No fim de `refresh`, **depois** de gravar a situação nova (a fatura zerada chama `refresh` de novo e tem de encontrar a coluna já atualizada):
```java
// RN-ASS-26: voltou do período sem acesso. É o único ponto que decide se esse período é cobrado.
if (row.status().blocksAll() && !next.blocksAll() && row.oldestOpenDue() == null && !today.isBefore(row.cycleEnd())) {
    openCycle(org, row, today, today.getDayOfMonth(), today);
}
```
- `row.status()` é a coluna gravada, que é a que o filtro usa: quem nunca foi barrado não recomeça.
- `oldestOpenDue == null` evita uma segunda fatura quando o painel reativa com dívida.
- `today < cycleEnd` cobre a cortesia (que empurra `cycle_end`) e a suspensão curta do painel.
- Cancelamento pedido ou feito não chega aqui: `of` devolve Cancelada.
- `today` da data em que o acesso volta, não a do provedor (D3).
- Não há choque com `unique (organization_id, cycle_start)`: sem fatura em aberto e com o ciclo vencido, nenhuma fatura começa hoje.

`subscription/SubscriptionDailyJob.java`: `generate` passa a chamar `subscriptions.openCycle(org, row, row.cycleEnd(), row.anchorDay(), today)` e a condição de saída ganha `row.suspended()` (suspensa pelo painel não acumula fatura). `Invoicing` e `SeatPeaks` saem do construtor.

`Subscriptions.view`: a previsão usa `LocalDate from = row.cycleEnd().isBefore(today) ? today : row.cycleEnd()` em `compose` e no vencimento (`from.plusDays(DUE_DAYS)`), como `Invoicing.create`. Vale para toda situação com ciclo vencido.

**"Total devido de uma vez".** Antes de pagar: Faturas mostra a única fatura em aberto (o devido) e Resumo, a previsão da próxima. Ao pagar: `PaymentReturn` já recarrega as consultas (`InvoicesTab.tsx`, `onPaid={invalidateAll}`), e a fatura do ciclo novo aparece no mesmo momento. Nenhuma linha de tela muda.

**Como reverter a decisão.** Se o usuário quiser **cobrar o período suspenso**, troca-se só o corpo do `if` por:
```java
for (Row r = row; !today.isBefore(r.cycleEnd()); r = load(org, false).orElseThrow()) openCycle(org, r, r.cycleEnd(), r.anchorDay(), today);
```
Nascem na hora todas as faturas dos ciclos passados, com vencimento em hoje mais 10 dias, e a tela mostra o total de uma vez. Mudam junto: RN-ASS-26, CA7, CA9, CA10. Sem migração; quem já recomeçou fica como está. Para liberar também em Somente leitura, troca-se `blocksAll()` por `blocksWrites()` no lado `row.status()`.

Descartadas: só mudar `cycle_end` e esperar a tarefa do dia seguinte, como faz a cortesia (a fatura apareceria um dia depois, e cancelar no mesmo dia cortaria o acesso na hora); recomeçar em `InvoicePayments.markPaid` (não cobre a reativação pelo painel).

### 4.3 PLA-09: primeiro pagamento

**Causa.** `subscription/SubscriptionRefunds.java:45`: pega a primeira fatura `PAID`, inclusive a de R$ 0,00.
**Solução.** `and total_cents > 0` nessa consulta. Sem fatura assim, o 409 que já existe.
A janela conta do **primeiro** pagamento em dinheiro: quem já pagou uma fatura há mais de 7 dias continua sem direito na segunda.

### 4.4 ACA-12: vaga de unidade desativada

**Causa.** A visão `admin_seat` (`V93:113-118`) não olha a unidade, e o registro só é gravado por gatilhos em `account_link_unit` e `account_link` (`V93:142-145`); `organization/UnitDeactivation.java:80` só mexe em `unit`.
**Solução.** A visão junta a unidade ativa e um terceiro gatilho cobre `unit.active`. `UnitDeactivation` não muda: o registro sai no commit dela. O vínculo do Administrador com a unidade fica (histórico; RN-ORG-11).
Descartada: apagar `account_link_unit` na desativação (perde histórico e muda permissões).

Migração `V<próximo livre>__admin_seat_active_unit.sql` (V136 é da #1173; hoje o próximo é **V137**; conferir com `bash infra/scripts/numeracao.sh`):
```sql
-- Issue 1190 (RN-ASS-21, 22): a seat only counts in an active unit, and deactivating the unit writes the new total to admin_seat_log.
-- No new table, policy or grant: "create or replace view" keeps the grants, and the trigger function is the one from V93.
-- Revert (manual): drop trigger admin_seat_by_unit_active on unit; restore the view admin_seat from V93.
create or replace view admin_seat with (security_invoker = true) as
select l.organization_id, l.account_id, l.id as link_id, u.unit_id
from account_link_unit u join account_link l on l.id = u.link_id and l.organization_id = u.organization_id
join unit x on x.id = u.unit_id and x.organization_id = u.organization_id
where l.role = 'ADMINISTRATOR' and l.status = 'ACTIVE' and x.active
  and not exists (select 1 from account_link c where c.organization_id = l.organization_id and c.account_id = l.account_id
                  and c.role = 'COORDINATOR' and c.status = 'ACTIVE');

create constraint trigger admin_seat_by_unit_active after update of active on unit
    deferrable initially deferred for each row when (old.active is distinct from new.active) execute function admin_seat_log_record();

-- Units deactivated before this migration. The peak of the current cycle does not change (RN-ASS-23). With "force" an owner without BYPASSRLS would see no row.
alter table unit no force row level security;
alter table account_link no force row level security;
alter table account_link_unit no force row level security;
insert into admin_seat_log (organization_id, seats)
select g.organization_id, admin_seat_count(g.organization_id)
from (select distinct on (organization_id) organization_id, seats from admin_seat_log order by organization_id, id desc) g
where exists (select 1 from unit x where x.organization_id = g.organization_id and not x.active)
  and g.seats <> admin_seat_count(g.organization_id);
alter table account_link_unit force row level security;
alter table account_link force row level security;
alter table unit force row level security;
```
As colunas da visão são as mesmas, na mesma ordem: as funções do painel que a leem (V102, V128) continuam válidas.

### 4.5 PLA-18: data do pagamento (depois da #1173)

**Causa.** `subscription/InvoicePayments.java` (`markPaid`) e `subscription/Subscriptions.java:135-141` (`payFirstInvoice`) gravam `now(clock)` em `paid_at`.

**O que usar da #1173** (ainda fora da branch do épico): `integration/PaymentCharge.paidAt()` (`Instant`, nulo enquanto não aprovado), preenchido no simulador; e a regra de limites, hoje em `payment/PaymentConfirmations.paidAt(Attempt, PaymentCharge)`, **privada**.

**Solução.** Uma regra só: mover o corpo para `PaymentCharge`, e as três portas de entrada usarem.
```java
/** RN-PAG-10: a data que o provedor informa, entre a criação do link e agora; sem ela, ou no futuro, vale agora. */
public OffsetDateTime paidBetween(OffsetDateTime linkCreatedAt, OffsetDateTime now)
```
- `payment/PaymentConfirmations.paidAt`: passa a `return p.paidBetween(a.createdAt(), OffsetDateTime.now(clock));`. Único toque em `payment/`.
- `InvoicePayments`: `Link`, `LINK` e `row` ganham `created_at`; `prepare` passa `now` ao construir `Link`; `within` manda `p.paidBetween(link.createdAt(), now)` a `markPaid`, que grava.
- `signup/SignupFirstInvoice`: `Charge`, `CHARGE` e `charge` ganham `created_at` (e o `new Charge` de `pay`, com `now()`); `activate` passa a data em `SignupActivation.Paid`, que ganha `OffsetDateTime paidAt` no fim.
- `signup/SignupActivation:145` e `Subscriptions.payFirstInvoice(..., OffsetDateTime paidAt)`: repassam e gravam.

Continuam na hora do processamento: `activated_at`, situação, início do ciclo da primeira fatura, recomeço do ciclo e auditoria. Fatura de R$ 0,00: `Invoicing.create` não muda.
Sem correção de dados: a data original não foi guardada.

### 4.6 Arquivos em comum com a #1173

| Arquivo | #1173 | Este item | Como evitar conflito |
| --- | --- | --- | --- |
| `integration/PaymentCharge.java` | cria `paidAt` | etapa 4 acrescenta um método | só depois do merge dela |
| `payment/PaymentConfirmations.java` | muda muito | etapa 4, uma linha | idem |
| `docs/openapi.yaml` | descrições de `PaymentCase` e `PaymentStarted` | descrições da assinatura | trechos distantes; o Git resolve |
| migração | V136 | próximo livre | `numeracao.sh` antes do push |

Nas etapas 1 a 3, **nenhum arquivo de `payment/` é tocado**. Em `billing/`, a #1173 mexe em `ChargeActions` e `ChargeLocks`; aqui, em `ChargeGenerationJob`, `ChargeNoticeJob` e `ReminderJob`. Em `student/`, ela mexe em `Enrollments`; aqui, em `MajorityNoticeJob` e `PortalRequestJob`.
**Ordem:** etapas 1 a 3 já; esperar a #1173 no épico; `git merge origin/epico/1170-correcoes`; etapa 4. Se ela atrasar, não copiar o campo: esperar.

### 4.7 Contrato, MSW e telas

- `docs/openapi.yaml`, só descrição: `SubscriptionForecast.dueDate` ("Com o ciclo já vencido, conta de hoje."); `SubscriptionInvoice.paidAt` ("A data que o provedor informa (RN-PAG-10)."); `POST /subscription/invoices/{id}/payments` ("Se a assinatura estava sem acesso, o ciclo recomeça e a fatura dele nasce na hora (RN-ASS-26)."); `POST /platform/organizations/{id}/refund`: "Até 7 dias do primeiro pagamento **maior que zero**". Nenhum campo, rota ou código muda.
- **MSW e front:** nada muda. Nenhuma ação de auditoria nova: `subscription.invoice_generated` já tem texto.
- **Telas que este item pode mudar:** nenhuma. Mudam só dados: Resumo e Faturas da assinatura, vagas na assinatura e no painel.

### 4.8 Especificação (muda antes do código)

`docs/especificacao/16-assinatura.md`
- Tabela, Suspensa. Hoje: "Só a tela Assinatura e a exportação; portal indisponível". Novo: "Só a tela Assinatura e a exportação; portal indisponível; não nascem mensalidades nem saem avisos aos alunos (RN-ASS-27)".
- Tabela, Cancelada. Hoje: "Exportação por 30 dias". Novo: "Exportação por 30 dias; nada nasce nem é enviado aos alunos (RN-ASS-27)".
- RN-ASS-08, acrescentar: "Quem estava sem acesso recomeça o ciclo (RN-ASS-26)."
- RN-ASS-11, depois da primeira frase: "Conta o primeiro pagamento maior que zero, na data que o provedor informa (RN-PAG-10); fatura de R$ 0,00 não abre prazo nem é estornável."
- RN-ASS-21. Hoje: "Vaga é um Administrador ativo em uma unidade: …". Novo: "Vaga é um Administrador ativo em uma unidade ativa: …"; acrescentar ao fim: "Desativar a unidade libera as vagas dela."
- RN-ASS-22: "Toda criação, mudança de unidades e desativação de vínculo de Administrador" passa a "Toda criação, mudança de unidades e desativação de vínculo de Administrador, e toda desativação de unidade,".
- RN-ASS-23: "Desativar um Administrador ou tirar uma unidade dele" passa a "Desativar um Administrador, tirar uma unidade dele ou desativar a unidade".
- **RN-ASS-26 (nova).** "O período sem acesso não é cobrado. Quando a academia volta de Suspensa, ou de Cancelada por falta de pagamento, depois do fim do ciclo, a cobrança recomeça: o ciclo novo começa no dia em que o acesso volta (a confirmação do pagamento ou a reativação pelo painel), esse passa a ser o dia do ciclo, e a fatura dele nasce na hora, com vencimento em 10 dias, pelo maior número de vagas desde o início do último ciclo. Enquanto está suspensa pelo painel não nasce fatura. Em atraso e Somente leitura não mudam o ciclo: o mês seguinte é cobrado normalmente. (Decisão do agente, issue 1190.)"
- **RN-ASS-27 (nova).** "Em Suspensa, Cancelada e Encerrada não nascem mensalidades, não saem avisos, lembretes nem comunicados aos alunos e responsáveis, ninguém é bloqueado por atraso e os pedidos do portal ficam parados. Pagamento já feito continua sendo confirmado, com recibo. As cobranças em aberto ficam como estão. Ao voltar, nasce só a mensalidade do mês corrente; as dos meses sem acesso não nascem, e a gestão lança como avulsa o que quiser cobrar. Em Somente leitura e em Cancelamento agendado tudo segue normal. (Decisão do agente, issue 1190.)"
- "Fatura de R$ 0" (detalhes da 127), acrescentar: "Não conta como primeiro pagamento para o reembolso (RN-ASS-11)."

Outros: `01` RN-ORG-11, ao fim: "As vagas de Administrador da unidade deixam de contar (RN-ASS-21)."; `10` RN-COB-02, ao fim: "Sem acesso pela assinatura, não gera (RN-ASS-27)."; `13` RN-COM-06, ao fim: "Agendado que não saiu em até 24 horas do horário não é mais enviado sozinho: fica Agendado até a gestão editar ou cancelar."; `98` UC-14, passo 3: "…na hora (RN-ASS-08); se estava suspensa, o ciclo recomeça nesse dia (RN-ASS-26)."

### 4.9 Quem mais usa o que muda

| O que muda | Quem usa | Efeito |
| --- | --- | --- |
| `Subscriptions.refresh` | `invoicePaid`, `SubscriptionDailyJob`, `Cancellation`, `Courtesies`, `SubscriptionRefunds`, `PlatformSubscriptionActions.change` | recomeço só na volta com ciclo vencido e sem dívida; nos outros caminhos a condição é falsa |
| `admin_seat` | `SeatPeaks.current` e `list`; `admin_seat_count`; `platform_organizations` e `platform_organization_detail` (V128) | vaga de unidade desativada some das contagens |
| `admin_seat_log` | `SeatPeaks.peak`; alerta "troca de vaga" (V127) | desativar unidade conta como uma mudança no alerta |
| `subscription_invoice.paid_at` | `InvoicePayments.status`, lista e recibo, ficha do painel, `platform_funnel` (`min(paid_at)`), `SubscriptionRefunds` | passam à data do provedor |
| `payFirstInvoice`, `SignupActivation.Paid` | `SignupActivation:145`; `SignupFirstInvoice:295` e `SignupActivationIT:155` | parâmetro novo |

### 4.10 Testes que existem hoje

Quebram por construtor (acrescentar `OrganizationsInService`, com `@Autowired` nos ITs):
- `ChargeGenerationJob`: `ChargeGenerationJobIT:35`, `OneOffChargeIT:215`, `PortalRequestClosureIT:79`; `ChargeNoticeJob`: `ChargeNoticeIT:29,195`, `MinorRecipientIT:48`; `ReminderJob`: `ReminderBase:37`, `ReminderJobIT:183`, `ProofBlockDateIT:37`; `MajorityNoticeJob`: `MajorityNoticeJobIT:56,77`, `StudentDatesIT:121`; `AnnouncementSendJob`: `AnnouncementSendJobIT:32`; `OverdueBlockJob`: `BlockBase:38` e `OverdueBlockJobIT:155`.
- `OverdueBlockJobIT:155` simula a lista por `db.sql(...)`: passa a simular `OrganizationsInService.ids()`.
- `SubscriptionDailyJob`: `SubscriptionBase:83` e `SubscriptionLifecycleIT:267` (saem dois argumentos).
- Etapa 4: `SignupActivationIT:155` (`Paid`).

Quebram por dado: `AnnouncementSendJobIT` (`:48` e `:65`) agenda com 3 e 4 dias de atraso e espera o envio. Trazer as datas para menos de 24 horas; o que eles provam (envio único, falha isolada) não muda.

Lidos e sem quebra prevista: `SubscriptionBillingIT.paymentRestoresAccess` (paga Suspensa; só olha a situação), `SubscriptionLifecycleIT.situations`, `cancellation`, `courtesy`, `refund`, `PlatformSubscriptionActionsIT` (reativa antes do fim do ciclo). `identity/PlatformActionsIT:88-111` também não: o ciclo montado em `PlatformActionsBase.subscribed` vai até 01/11/2026 e o relógio dos testes está em 17/10/2026, então a reativação não recomeça.

### 4.11 Riscos

- **Cobertura de 100%** em `subscription`, `billing` e `deactivation`: cada parte das condições novas tem critério.
- **Travas:** o recomeço roda na transação do pagamento, com fatura e assinatura já travadas; só insere e atualiza a própria assinatura. Dois avisos do mesmo pagamento: o segundo encontra a fatura paga.
- **Se o recomeço falhar**, o pagamento inteiro é desfeito e a conciliação tenta de novo: nunca fica pago sem ciclo.
- **Bloqueio na volta:** aluno que pagou no balcão durante a suspensão pode ser bloqueado antes de a gestão dar a baixa. Hoje já é bloqueado durante a suspensão; pagar e dar a baixa reativa.
- **Mensalidade não criada na Suspensa** é receita que a academia precisa lançar à mão (avulsa, com vencimento de hoje em diante). Ver D2.
- **Custo:** uma leitura por organização a cada rodada das tarefas; irrelevante no volume previsto.
- **Isolamento e permissões:** leitura por `provision`, com a RLS da própria organização; nenhuma rota, papel ou permissão muda. A visão segue `security_invoker`, e a unidade é casada também pela organização.
- **Boleto (PLA-18):** o prazo de 7 dias passa a contar do pagamento, não da compensação; o boleto pago antes de compensar perde esses dias. É o texto da regra.

## 5. Tarefas

Em cada etapa: especificação, teste, ver falhar pelo motivo certo, corrigir. `IT=` é o valor de `-Dit.test` em
`./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=<Classes>" -Djacoco.skip=true`. Uma suíte por vez na máquina.

**Etapa 1 (PLA-07)**
- [x] T1: RN-ASS-27, tabela de situações, RN-COB-02, RN-COM-06 — cobre CA20 — prova: leitura do diff.
- [x] T2: `subscription/OrganizationsInServiceIT` (novo, sobre `SubscriptionBase`: `ids()` em cada situação, sem assinatura, CA3 com o relógio às 02:00) e `subscription/StudentJobsOutOfServiceIT` (novo: as sete tarefas nas três situações e o controle em Somente leitura; CA4 e CA6). Para montar sem depender do dia: `suspended_at` preenchido dá Suspensa, `canceled_at` de hoje dá Cancelada e antigo dá Encerrada. CA5 em `AnnouncementSendJobIT` — cobre CA1 a CA6.
- [x] T3: `OrganizationsInService`, as sete tarefas e os testes de 4.10 — cobre CA1 a CA6 — prova: `IT=OrganizationsInServiceIT,StudentJobsOutOfServiceIT,AnnouncementSendJobIT,RecessIT,ChargeGenerationJobIT,ChargeNoticeIT,MinorRecipientIT,ReminderJobIT,ProofBlockDateIT,OneOffChargeIT,OverdueBlockJobIT,OverdueFlowIT,MajorityNoticeJobIT,StudentDatesIT,PortalRequestJobIT,PortalRequestClosureIT`; mais as outras subclasses de `ReminderBase` e `BlockBase`.

**Etapa 2 (PLA-06)**
- [x] T4: RN-ASS-26, RN-ASS-08, UC-14 e as descrições do contrato — cobre CA20 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`.
- [x] T5: casos em `SubscriptionLifecycleIT` (CA7 a CA9, CA11, CA13), `PlatformSubscriptionActionsIT` (CA10) e `SubscriptionBillingIT` (CA12); `openCycle`, `refresh`, `view`, `SubscriptionDailyJob` — prova: `IT=SubscriptionLifecycleIT,SubscriptionBillingIT,PlatformSubscriptionActionsIT,InvoiceCheckoutIT,SubscriptionGuardIT,SubscriptionScreenIT,SubscriptionIsolationIT,PlatformActionsIT,PlatformActionsIsolationIT`.

**Etapa 3 (PLA-09, ACA-12)**
- [x] T6: RN-ASS-11, 21, 22, 23, RN-ORG-11 e a descrição do reembolso — cobre CA20 — prova: a da T4.
- [x] T7: `SubscriptionRefunds` e casos em `SubscriptionLifecycleIT` — cobre CA14, CA15 — prova: `IT=SubscriptionLifecycleIT,PlatformActionsIT`.
- [x] T8: migração; `subscription/AdminSeatActiveUnitMigrationIT` no molde de `signup/SignupPaymentChecksMigrationIT` (esquema à parte, dono sem `BYPASSRLS`); casos em `SeatPeaksIT` e, pela rota, em `UnitDeactivationIT` — cobre CA16, CA17 — prova: `bash infra/scripts/numeracao.sh`; `IT=AdminSeatActiveUnitMigrationIT,SeatPeaksIT,UnitDeactivationIT,SubscriptionScreenIT,PlatformOrganizationsIT,PlatformOrganizationDetailIT,PlatformAlertsIT,SeedDataIT`.

**Etapa 4 (PLA-18), com a #1173 já no épico**
- [x] T9: `git merge origin/epico/1170-correcoes`; conferir se `PaymentCharge.paidAt()` e a regra de limites entraram como descrito em 4.5.
- [x] T10: `paidBetween`, `InvoicePayments`, `SignupFirstInvoice`, `SignupActivation`, `payFirstInvoice`; casos em `SubscriptionBillingIT` (pagar com `onPage`, avançar o relógio, `pay.apply`) e `SignupCheckoutIT` — cobre CA18, CA19 — prova: `IT=SubscriptionBillingIT,SubscriptionLifecycleIT,InvoiceCheckoutIT,SignupCheckoutIT,SignupActivationIT,SignupFirstInvoiceIT,PaymentDateIT`.

## 6. Decisões

- D1 (muda o comportamento visível): **período suspenso não é cobrado; o ciclo recomeça.** Conferido: nem `16-assinatura.md`, nem `decisoes-canvas.md`, nem as decisões da #127 e da #138 dizem se é cobrado; a D2 da #127 só diz "com fatura em aberto não nasce outra". Opções: (a) recomeçar (recomendada); (b) cobrar todos os ciclos de uma vez; (c) cobrar só os dias até a suspensão. Motivo: sem portal nem gestão não houve serviço, e a surpresa das faturas é o que afasta quem quer voltar. Custo de (a): os cerca de 10 dias de Somente leitura entre o fim do ciclo e a suspensão saem de graça, e o dia de vencimento muda. Trocar para (b) é a mudança de uma linha descrita em 4.2.
- D2 (visível): **na Suspensa também não nasce mensalidade de aluno**, e não só na Cancelada e na Encerrada. Opções: (a) não nasce (recomendada); (b) nasce em silêncio e o aviso sai na volta. Motivo: com (b), a academia que volta dispara de uma vez cobranças vencidas e bloqueios contra quem já pagou no balcão, sem tempo de dar baixa; e-mail enviado não se desfaz, cobrança que falta se lança. Reverter: `ChargeGenerationJob` volta a usar `active_organization_ids()` pulando só Cancelada e Encerrada, e muda a RN-ASS-27.
- D3 (visível): o recomeço conta do dia em que o acesso volta, não da data do provedor. Motivo: num boleto compensado depois, os dias entre pagar e voltar também foram sem acesso; e é o critério da D6 da #1173. Pago e confirmado no mesmo dia, dá no mesmo.
- D4 (visível): vale também para quem volta de Cancelada por dívida e para a suspensão feita pelo painel. Motivo: mesma falta de serviço. Pagar depois de Cancelada já devolvia o acesso; este item não muda isso.
- D5 (visível): Somente leitura não recomeça. Motivo: portal e cobranças funcionaram.
- D6 (visível, **para todas as academias**): comunicado agendado com mais de 24 horas de atraso não sai sozinho. Motivo: é a única tarefa que mandaria texto vencido na volta; a RN-COB-17 já diz que "dia perdido não é recuperado". Alternativa: aceitar o envio atrasado e tirar a condição.
- D7 (visível): fatura do recomeço nasce na hora, não na madrugada seguinte. Motivo: "total devido mostrado de uma vez".
- D8 (visível): a vaga da unidade desativada sai da conta na hora, mas o pico do ciclo corrente fica. Motivo: RN-ASS-23.
- D9 (visível): o prazo do reembolso conta da data do provedor, inclusive no cadastro. Motivo: texto da RN-ASS-11 e da issue.
- D10 (técnica): conciliação, recibos e tarefas internas continuam em toda situação. Motivo: dinheiro já pago não pode ficar sem baixa (RN-PAG-12).

Aprovação (26/12/2026): D1 a D10 nas opções recomendadas, inclusive a D1, decidida pelo agente; o recomeço fica num ponto só (4.2), para a troca continuar sendo de uma linha.

## Construção

Comando dos testes de integração, numa chamada só: `./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=<Classes>" -Djacoco.skip=true`.

As quatro etapas estão feitas. A 4 (T9 e T10, CA18 e CA19) veio depois do merge da #1173.

### Prova das etapas 1 a 3

- **Antes da correção** (cópia do código antigo com os testes novos; `OrganizationsInService` devolvendo todas as organizações): 66 testes, 16 falhas, todas pelo motivo esperado. Em Suspensa, Cancelada e Encerrada as tarefas geravam e avisavam; o comunicado velho saía; o ciclo não recomeçava; o reembolso pegava a fatura de R$ 0,00; a vaga não saía; a V137 não existia. Passaram, como previsto, os casos que não podem regredir: CA4, CA8, CA13, a segunda parte do CA10 e o controle em serviço.
- **Depois:** 260 testes de integração em 43 classes (as das tarefas T3, T5, T7 e T8, mais `PaymentCasesIT`, `DailyCatchUpIT`, `HomologationSeedIT`, `SignupActivationIT` e `OnboardingIT`) e 16 unitários (`OpenApiContractTest`, `ContractRoutesTest`, `SubscriptionSituationTest`, `SubscriptionGuardFilterTest`), sem falha.
- **Proteções retiradas**, todas na mesma rodada, 8 falhas em 35: lendo a coluna `status` no lugar do cálculo, os dois casos de `OrganizationsInServiceIT` e `outOfService` e `backInService`; sem as condições "sem dívida" e "ciclo vencido" no recomeço, `reactivationWithoutRestart` e `courtesyInsteadOfRestart`; sem `row.suspended()` na tarefa diária, `reactivationRestartsTheCycle`; sem o `no force` na V137, `correctsTheLog`.
- Fatura zerada do recomeço: `freeRestart` prova uma fatura só, um ciclo de desconto gasto e nenhum laço. `refresh` repetido no mesmo dia: `restartsAfterSuspension` e `freeRestart`.
- `bash infra/scripts/numeracao.sh`: sem repetição.

### Ajuste e etapa 4

- **Ajuste em `OrganizationsInService`:** a falha ao ler a assinatura de uma organização a deixa fora da rodada, com o id e a classe do erro no log; as outras seguem. Antes, parava a tarefa inteira.
- **T9:** a #1173 entrou como 4.5 descrevia (`PaymentCharge.paidAt()` e a regra de limites privada em `PaymentConfirmations`). `AdminSeatActiveUnitMigrationIT` passou a partir da V136, para provar só a V137.
- **Antes da correção:** os 5 casos novos (1 do ajuste, 2 do CA18, 2 do CA19) falharam pelo motivo esperado: a exceção subia e `paid_at` era o dia do processamento.
- **Depois:** 172 testes de integração e 28 unitários (contrato incluído). Na primeira rodada, 1 erro de preparo do próprio teste do CA18 (segundo Coordenador na mesma organização); corrigido o teste, só `SubscriptionBillingIT` rodou de novo, 16 de 16.
- Sem data ou com data no futuro: provado em `PaymentChargeTest`, na regra que cobrança, fatura e cadastro usam.
- **Cobertura de linhas** (JaCoCo, soma das duas rodadas): 100% nas classes mudadas de `subscription`, `billing` e `deactivation`. Não é a medida dos pacotes inteiros, que fica para a suíte completa.

### Desvios do plano

- O pico da previsão em `Subscriptions.view` também vai até hoje quando o ciclo já venceu (o plano mudava só o preço e o vencimento). Sem isso, uma vaga que entrou e saiu depois do fim do ciclo ficaria fora da previsão e dentro da fatura, contra o CA12.
- Comunicado com exatamente 24 horas de atraso ainda sai (`>=`; o plano trazia `>`): é o que dizem o CA5 e a RN-COM-06.
- A tarefa diária usa `row.oldestOpenDue()` no lugar de uma consulta igual, que já estava na linha lida.
- "Na data que o provedor informa" (RN-ASS-11) e a descrição de `SubscriptionInvoice.paidAt` entraram só na etapa 4, quando passaram a ser verdade.
- `AnnouncementSendJobIT`: os comunicados com 3 e 4 dias de atraso passaram a ter menos de 24 horas, porque o envio atrasado deixou de existir; o que eles provam não mudou.

## Verificação

### Rodada 1 — OK

- Leitura do diff de produção inteiro: o recomeço do ciclo fica num `if` só, em `Subscriptions.refresh`; as sete tarefas usam a mesma lista de academias; a V137 devolve o `force` da RLS nas três tabelas.
- Com a branch do épico trazida (#1173, #1179, #1186 e #1193): 318 testes rápidos e 184 de integração em 22 classes, 0 falhas. Inclui os testes em comum com a #1186 (`ReminderJobIT`, `BlockWarningIT`, `ProofBlockDateIT`, `MinorRecipientIT`). `numeracao.sh` sem repetição.
