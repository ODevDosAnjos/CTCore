# 1174 — Reajuste de plano: valor certo na cobrança já gerada e aviso a todos os afetados

Origem: issue #1174 (épico #1170, achados COB-02, COB-03, COB-09 e COB-10). Branch: `item/1174-reajuste-valor-e-aviso`.
Tempos: especificar não registrado · construir 39 (duas sessões) · verificar 20 · entregar 2

Tamanho: cabe num PR revisável. São 5 etapas, um commit cada (seção 5). Só back-end, uma migração, especificação, texto do contrato e testes. O front não muda.
As linhas citadas são da `dev` em `e269cdf0`. Caminhos curtos (`billing/…`, `plan/…`) ficam em `backend/src/main/java/br/com/ctcore/`.

## 1. Objetivo

Fazer o reajuste de plano:
- calcular a cobrança já gerada com o benefício que ela tinha ao nascer (RN-PLA-05, RN-BEN-04);
- cancelar a mensalidade que ficaria em R$ 0,00 (RN-COB-04);
- avisar todos os afetados, uma vez só, com um e-mail que diz o que mudou (RN-PLA-04).

Fora do escopo:
- corrigir cobranças que o código antigo já reajustou errado: o valor anterior não está gravado em lugar nenhum e não há produção (D7);
- devolver dinheiro ou gerar crédito quando o plano fica mais barato, e desfazer diferença de reajuste já criada (D6);
- pagamento feito por link, Pix ou boleto com o valor antigo: já tem regra (RN-PAG-19). Ver "Riscos" e o achado à parte no fim da seção 4;
- a prévia "Próximas mensalidades" (#1186) e a tela de volta do pagamento (#1187).

## 2. Requisitos

- R1 (COB-02): a cobrança guarda o tipo e o valor do benefício com que nasceu; o ajuste da cobrança aberta e a diferença da paga usam esses dados, não os de hoje.
- R2 (COB-03): no ajuste, a mensalidade que ficaria em R$ 0,00 é cancelada na mesma transação, com motivo e auditoria. Nunca fica aberta em zero.
- R3 (COB-09): a contagem de afetados e o e-mail usam o plano da próxima mensalidade: entra quem tem troca pendente para o plano, sai quem tem troca pendente para outro. Quem paga recebe um só e-mail por reajuste.
- R4 (COB-10): o e-mail diz o que mudou na cobrança já gerada (valor de antes e de depois, ou cancelada). Só diz "a partir da próxima cobrança gerada" quando nenhuma cobrança de quem recebe mudou.
- R5: as cobranças que já existem ganham o tipo e o valor do benefício; mensalidade aberta em R$ 0,00 é cancelada.
- R6: a especificação e o contrato descrevem R1 a R4.

## 3. Critérios de aceite

"Falha hoje" quer dizer que o teste precisa falhar antes da correção.

R1:
- CA1 (falha hoje): dado um plano de R$ 200,00 e um aluno com 10% de desconto cuja mensalidade foi criada pela geração mensal (R$ 180,00, a vencer), quando o benefício é editado para 100% e o plano vai a R$ 250,00 com "ajustar", então a mensalidade fica em R$ 225,00 (plano 25000, desconto 2500). Hoje fica em R$ 0,00.
- CA2 (falha hoje): dada uma mensalidade nascida com desconto fixo de R$ 50,00, quando o benefício vira 10% e o plano vai de R$ 200,00 a R$ 250,00 com "ajustar", então ela fica em R$ 200,00 (hoje, R$ 225,00). O resultado é o mesmo se o benefício foi encerrado ou venceu depois da geração.
- CA3 (falha hoje): dada uma mensalidade futura paga por R$ 180,00 (plano de R$ 200,00, 10%), quando o benefício vira 100% e o plano vai a R$ 250,00 com "cobrar a diferença", então nasce uma diferença de R$ 45,00 com o mesmo tipo e valor de benefício da original. Hoje não nasce nada.
- CA4 (falha hoje): dada a geração mensal ou a primeira cobrança da matrícula com benefício válido, então a cobrança grava `benefit_type` e `benefit_value`; sem benefício, com benefício vencido, taxa, avulsa e parcela ficam nulos; o banco recusa `benefit_id` sem os dois campos e os campos sem `benefit_id`.
- CA5 (falha hoje): dada uma cobrança nascida com percentual, quando o benefício vira valor fixo, então `GET /charges/{id}` continua com `composition.benefitType` = `PERCENT`.

R2:
- CA6 (falha hoje): dada uma mensalidade a vencer com desconto fixo de R$ 50,00, quando o plano vai de R$ 200,00 a R$ 40,00 com "ajustar", então ela fica `CANCELED`, com motivo "Valor zerado pelo reajuste do plano", quem reajustou e a data, guardando os R$ 150,00 que tinha; há um `charge.canceled` na auditoria e o id aparece em `canceledCharges` do `plan.repriced`.
- CA7 (falha hoje): dado o CA6, quando a geração do mesmo mês roda de novo e o plano depois sobe com "ajustar", então não nasce outra mensalidade e a cancelada não volta.
- CA8 (não regressão): plano a R$ 50,01 com desconto de R$ 50,00 deixa a mensalidade aberta em R$ 0,01; mensalidade em conferência, paga ou vencida não muda.

R3:
- CA9 (falha hoje): dado um plano com 3 alunos ativos, um deles com troca pendente para outro plano, e mais 2 alunos de outro plano com troca pendente para este, quando se consulta o impacto, então `studentsAffected` é 4 (hoje, 3); `studentsUsing` da lista e do resumo continua 3.
- CA10 (falha hoje): no mesmo cenário, com "manter", então os 2 que entram recebem o e-mail e o que sai não recebe.
- CA11 (falha hoje): dado um responsável financeiro de 2 menores no plano, quando o valor muda, então ele recebe 1 e-mail (hoje, 2 iguais).

R4:
- CA12 (falha hoje): dada uma mensalidade a vencer de R$ 150,00, quando o plano vai a R$ 170,00 com "ajustar", então o e-mail traz a mensalidade, o aluno, o vencimento, "de R$ 150,00 para R$ 170,00" e "vale também para as próximas mensalidades", e não traz "a partir da próxima cobrança gerada".
- CA13 (falha hoje): dado o CA6, então o e-mail diz que a mensalidade foi cancelada e que não há nada a pagar.
- CA14 (falha hoje): dado um aluno com troca pendente para outro plano e uma mensalidade a vencer deste plano, quando o reajuste ajusta essa mensalidade, então o e-mail dele diz o que mudou nela e não fala das próximas.
- CA15 (não regressão): com "manter", o e-mail traz as duas frases de hoje; falha de envio não desfaz o reajuste e vai ao log só com a classe do erro.

R5 e R6:
- CA16: dado um banco na versão anterior, com dono sem `BYPASSRLS`, quando a migração roda, então: benefício não editado grava o tipo e o valor dele; benefício editado depois grava um desconto fixo igual ao que foi descontado; a diferença copia a cobrança de origem; mensalidade aberta em R$ 0,00 fica cancelada com motivo; cobrança sem benefício fica nula.
- CA17: RN-PLA-04, RN-PLA-05, RN-COB-03, RN-COB-04 e o contrato dizem o que o sistema faz.

## 4. Plano técnico

### 4.1 Causa raiz

- COB-02: a cobrança guarda `benefit_id` e os centavos (`plan_cents`, `benefit_cents`, `amount_cents`; V39), mas não o tipo nem o valor do benefício. `billing/Repricing.java:62` e `:73-76` leem `type` e `value` na tabela `benefit`, que `benefit/BenefitWrite.java:202` altera na própria linha. `billing/ChargeActions.java:123,127` (gaveta) lê do mesmo jeito.
- COB-03: `billing/Repricing.java:65-70` grava qualquer valor, inclusive zero, e não muda a situação. A geração e a matrícula já barram o zero (`MonthlyGeneration.java:133`, `FirstCharges.java:65`).
- COB-09: `plan/PlanWrite.java:174` e `billing/Repricing.java:44-47` filtram só `plan_id`. A troca pendente fica em `enrollment_modality.next_plan_id` (`student/Enrollments.java:463`) e só vira `plan_id` na geração (`MonthlyGeneration.java:115-119,130-132`).
- COB-10: `plan/PlanWrite.java:209-218` manda o mesmo texto fixo (`messages.properties:147`) a todos, sem olhar o resultado do ajuste.

### 4.2 Solução

- **Guardar tipo e valor na cobrança** (`benefit_type`, `benefit_value`). Os centavos não bastam: R$ 50,00 de desconto em R$ 200,00 pode ser 25% ou R$ 50,00 fixos, e cada um dá um resultado diferente no reajuste.
- **Cancelar a zerada com o caminho que já existe**, `ChargeActions.cancelLocked(org, actor, id, motivo, ip)` (`:214`), que grava situação, motivo, quem, quando e auditoria.
- **Uma consulta só** para contar e para avisar, com `coalesce(next_plan_id, plan_id)`.
- **O ajuste devolve o que mudou** (aluno, mês, vencimento, antes, depois), e o e-mail é montado com isso.

Descartadas:
- ler o benefício no histórico da auditoria: consulta frágil, para dado que a cobrança deveria ter;
- impedir a edição de benefício com cobrança aberta: contraria a RN-BEN-04;
- marcar a zerada como paga: criaria pagamento e recibo de R$ 0,00;
- `check` no banco proibindo mensalidade aberta em zero: os 5 `insert` já barram o zero, e o check só trocaria um cancelamento por um erro 500;
- modelo de e-mail novo: exigiria mudar `email_message_template_check`; o texto varia dentro do mesmo modelo.

### 4.3 A conta, em centavos

Função atual, sem mudança (`benefit/Benefits.java:60-63`): percentual desconta `(plano × valor + 50) / 100`; fixo desconta o valor; o resultado nunca é menor que zero.

| Benefício ao nascer | Antes (plano → cobrança) | Plano novo | Cobrança depois | Observação |
| --- | --- | --- | --- | --- |
| 10% | 20000 → 18000 | 25000 | 22500 | igual se o benefício virou 100% (hoje dá 0) |
| 10% | 20000 → 18000 | 20001 | 18001 | desconto 2000 |
| 10% | 20000 → 18000 | 4000 | 3600 | redução |
| 33% | — | 9999 | 6699 | desconto 3300 |
| Fixo 5000 | 20000 → 15000 | 25000 | 20000 | igual se virou 10% (hoje dá 22500) |
| Fixo 5000 | 20000 → 15000 | 5001 | 1 | continua aberta |
| Fixo 5000 | 20000 → 15000 | 5000 ou 4000 | 0 | cancelada |
| 99% | 10000 → 100 | 10001 | 100 | a composição muda, o valor não; sem linha no e-mail |
| Sem benefício | 20000 → 20000 | 25000 | 25000 | mesmo que ganhe benefício depois |
| Bolsa de 100% | não gera | — | — | não há cobrança a ajustar |

Diferença da paga: `valor novo − pago − diferenças já criadas`. Com 10% e R$ 180,00 pagos: plano 25000 gera 4500; depois 26000 gera mais 900. Resultado zero ou negativo não gera nada.

Só cobrança com benefício pode zerar: o plano vale no mínimo 1 centavo (`PlanWrite`, 1 a 99999999).

### 4.4 A cobrança que ficaria em R$ 0,00

- Situação `CANCELED`; motivo `OTHER` com o texto fixo; `canceled_by_account_id` é quem reajustou (D2). A composição e o valor de antes ficam como estavam.
- Auditoria: `charge.canceled` (situação, motivo e quem; o valor anterior fica na própria cobrança, que o guarda), mais `canceledCharges` em `plan.repriced` (ids) e em `plan.updated` (quantidade).
- Sai sozinha de Em atraso, lembretes, bloqueio e balcão, porque todos pedem `OPEN`.
- O mês não é gerado de novo: o índice `charge_monthly_once` vale em qualquer situação. Se o plano subir depois, ela não volta (D5).
- Pagamento online aberto: igual ao cancelamento manual. Se o dinheiro entrar, `PaymentConfirmations.settle` (`:265-268`) abre o caso "sem baixa" (RN-PAG-19) para a gestão resolver.

### 4.5 Quem é afetado

| Aluno | Contagem na janela | E-mail com "manter" | E-mail com "ajustar" |
| --- | --- | --- | --- |
| Ativo no plano, sem troca | sim | próximas | próximas; e a cobrança, se mudou |
| Troca pendente **para** o plano | sim | próximas | próximas |
| Troca pendente **para outro** plano | não | não recebe | só a cobrança, se mudou |
| Bloqueado ou encerrado | não (como hoje) | não recebe | só a cobrança, se mudou |

- Aluno com encerramento solicitado continua contado e avisado, como hoje: a modalidade segue ativa e o pedido pode ser recusado.
- Agrupa pelo endereço de quem paga (`PayerEmail.forStudent`), sem diferenciar maiúsculas: um e-mail por endereço, com uma linha por cobrança que mudou.

### 4.6 Textos do e-mail

Mesmo modelo (`PLAN_RATE_ADJUSTED`) e mesmo assunto. Em `backend/src/main/resources/messages.properties`, trocar a linha 147 por:

```properties
mail.plan-rate-adjusted.body=O valor do plano {0} passou a ser {1}.
mail.plan-rate-adjusted.next=O novo valor vale a partir da próxima cobrança gerada.
mail.plan-rate-adjusted.adjusted=A mensalidade {0} de {1}, com vencimento em {2}, ainda não foi paga e também mudou: de {3} para {4}.
mail.plan-rate-adjusted.canceled=A mensalidade {0} de {1}, com vencimento em {2}, foi cancelada: com o novo valor e o desconto do aluno, não há nada a pagar.
mail.plan-rate-adjusted.upcoming=O novo valor vale também para as próximas mensalidades.
```

| Caso de quem recebe | Partes, separadas por linha em branco |
| --- | --- |
| Nenhuma cobrança mudou | `body` + `next` |
| Alguma mudou e algum aluno segue no plano | `body` + linhas `adjusted`/`canceled` + `upcoming` |
| Alguma mudou e nenhum aluno segue no plano | `body` + linhas `adjusted`/`canceled` |

Mês em `MM/yyyy` e data em `dd/MM/yyyy`, como nos outros avisos de cobrança (`ChargeNoticeJob.java:93`, `ReminderSender.java:29-30`). Não usar apóstrofo nos textos (`MessageFormat`). A chave `.body` precisa continuar existindo (`EmailRegistryIT.registry`).
A diferença de reajuste continua com o aviso próprio dela (`READJUSTMENT_DIFF`, enviado pelo `ChargeNoticeJob`), sem mudança.

### 4.7 Arquivos a mudar

**`billing/ChargePricing.java`**: `Composition(UUID planId, long planCents, UUID benefitId, String benefitType, Long benefitValue, long benefitCents, long amountCents)`. Sem benefício aplicado, os dois campos novos são nulos; com benefício, `benefit.type()` e `benefit.value()`.

**`billing/MonthlyGeneration.java:138-145`** (`apply`) e **`billing/FirstCharges.java:85-92`** (`insert`): gravar `benefit_type` e `benefit_value` a partir da `Composition`. Em `FirstCharges.java:75` (taxa), passar os dois nulos.

**`billing/Repricing.java`**: construtor `(@Lazy JdbcClient jdbc, ChargeActions actions, Clock clock)`. Não há ciclo no Spring: `ChargeActions` depende de `Permissions`, `AuditService` e `Charges`, e nenhum deles usa `Plans` ou `Repricing`.

```java
private static final Clean ZEROED = new Clean(Reasons.OTHER, "Valor zerado pelo reajuste do plano");

/** Mensalidade em aberto que o reajuste mudou; {@code after} zero é a cancelada (RN-COB-04), que guarda o valor de antes. */
public record Change(UUID charge, UUID student, String studentName, LocalDate reference, LocalDate dueOn, long before, long after) {}

public record Result(List<Change> adjusted, List<Change> canceled, List<UUID> created) {}

/** RN-PLA-04: alunos com modalidade ativa que estarão neste plano na próxima mensalidade; a troca pendente (RN-MAT-15) vale no lugar do plano de hoje. */
public List<UUID> nextStudents(UUID org, UUID planId) {
    return jdbc.sql("select distinct student_id from enrollment_modality where organization_id = :org and coalesce(next_plan_id, plan_id) = :plan and status = 'ACTIVE'")
            .param("org", org).param("plan", planId).query(UUID.class).list();
}

// apply(UUID org, UUID unit, UUID planId, long newCents, boolean adjustUnpaid, boolean chargeDifference, AuditActor by, String ip): parte das abertas
var open = jdbc.sql("select c.id, c.student_id, s.name, c.reference_month, c.due_on, c.amount_cents, c.benefit_type, c.benefit_value from charge c "
        + "join student s on s.organization_id = c.organization_id and s.id = c.student_id where c.organization_id = :org and c.plan_id = :plan "
        + "and c.type = 'MONTHLY' and c.status = 'OPEN' and c.due_on >= :today order by c.id for update of c")
        .param("org", org).param("plan", planId).param("today", today)
        .query((rs, n) -> new Change(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3), rs.getObject(4, LocalDate.class),
                rs.getObject(5, LocalDate.class), rs.getLong(6), value(rs.getString(7), rs.getObject(8, Long.class), newCents))).list();
for (Change c : open) {
    if (c.after() == 0) {
        actions.cancelLocked(org, by, c.charge(), ZEROED, ip);
        canceled.add(c);
        continue;
    }
    jdbc.sql("update charge set plan_cents = :plan, benefit_cents = :discount, amount_cents = :amount where organization_id = :org and id = :id")
            .param("plan", newCents).param("discount", newCents - c.after()).param("amount", c.after()).param("org", org).param("id", c.charge()).update();
    adjusted.add(c);
}
```

- Diferença (`:73-91`): trocar o `join` com `benefit` por `c.benefit_type, c.benefit_value`; acrescentar `c.organization_id = :org`; no `insert`, gravar os dois campos copiados da original. Sem isso, o check novo recusa a diferença de cobrança com benefício.
- `value(String type, Long value, long planCents)`: tipo nulo devolve o plano inteiro.
- `students(planId)` e `counts(...)` ficam como estão.

**`billing/ChargeActions.java:123,127`** (`read`): `c.benefit_type` no lugar de `b.type`, e sai o `left join benefit b`.

**`plan/Plans.java:191-203`**: `studentsAffected(planId)` dá lugar a `nextStudents(org, planId)`; `applyRepricing(org, unitId, planId, newCents, adjustUnpaid, chargePaidDifference, AuditActor by, String ip)`. Os dois só delegam.

**`plan/PlanWrite.java`**:
- construtor recebe também `MessageSource messages`;
- `update` (`:148-190`): `affected` vem de `plans.nextStudents(...)`; uma lista `changed` recebe os `adjusted` e `canceled` com `before != after`; auditoria com `canceledCharges`; `applyRepricing(..., actor(who), ip)`. Nos `adjustedCharges` da auditoria, usar `Change::charge`;
- `impact` (`:275`): `plans.nextStudents(who.organizationId(), id).size()`;
- `notifyRate`: agrupar por endereço e mandar com `sendText`.

```java
/** RN-PLA-04: depois do commit, um e-mail por endereço de quem paga, com o que mudou para os alunos dele; falha de envio nunca desfaz a alteração. */
private void notifyRate(UUID org, String plan, long cents, Set<UUID> affected, List<Repricing.Change> changed) {
    Set<UUID> students = new LinkedHashSet<>(affected);
    changed.forEach(c -> students.add(c.student()));
    Map<String, List<UUID>> byPayer = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
    for (UUID s : students) {
        quietly(org, () -> payers.forStudent(org, s).ifPresent(to -> byPayer.computeIfAbsent(to.strip(), k -> new ArrayList<>()).add(s)));
    }
    byPayer.forEach((to, own) -> quietly(org, () -> email.sendText(org, to, EmailTemplate.PLAN_RATE_ADJUSTED, text("subject"), rateText(plan, cents, own, affected, changed))));
}
```

- `quietly(org, passo)`: o `try/catch` de hoje, com o mesmo log (`plan rate notice failed org={} cause={}`). Fica um por aluno e um por envio, para uma falha não calar os outros.
- `rateText(...)`: monta as partes da tabela da 4.6 com `String.join("\n\n", partes)`. `EmailService.sendText` (`:93`) escapa o texto e troca `\n` por `<br>`; o modelo é o de `student/PortalRequests.java:446-458`.

**Testes**: seção 4.11 e seção 5.

### 4.8 Migração

`backend/src/main/resources/db/migration/V<próximo livre>__charge_benefit_terms.sql` (com o #1169, o próximo é V134; conferir com `bash infra/scripts/numeracao.sh`). Testada no laboratório 07 dentro de transação desfeita, como superusuário e como dono comum sem `BYPASSRLS`.

```sql
-- Issue 1174 (RN-PLA-05, RN-BEN-04): a cobrança guarda o tipo e o valor do benefício com que nasceu; o reajuste usa esses, não os de hoje.
-- Revert (manual): alter table charge drop constraint charge_benefit_terms_check, drop column benefit_type, drop column benefit_value;
alter table charge add column benefit_type text, add column benefit_value bigint;

-- Só durante o preenchimento: com "force", o dono das tabelas também é barrado pela política.
alter table charge no force row level security;
alter table benefit no force row level security;

-- Cobrança que já existe: o benefício de hoje, se ele explica o desconto gravado; senão (editado depois), um desconto fixo igual ao que foi descontado.
update charge c
set benefit_type = case when t.explains then t.type else 'AMOUNT' end,
    benefit_value = case when t.explains then t.value else c.benefit_cents end
from (select x.id, b.type, b.value,
             x.benefit_cents = least(x.plan_cents, case b.type when 'PERCENT' then (x.plan_cents * b.value + 50) / 100 else b.value end) as explains
      from charge x join benefit b on b.id = x.benefit_id
      where x.type <> 'READJUSTMENT_DIFF') t
where t.id = c.id;
-- A diferença de reajuste não tem desconto próprio: copia o da cobrança de origem.
update charge d
set benefit_type = o.benefit_type, benefit_value = o.benefit_value
from charge o
where o.id = d.origin_charge_id and d.type = 'READJUSTMENT_DIFF' and d.benefit_id is not null;

-- RN-COB-04: mensalidade aberta que um reajuste antigo deixou em R$ 0,00.
update charge
set status = 'CANCELED', reason_code = 'OTHER', reason = 'Valor zerado pelo reajuste do plano', canceled_at = now()
where type = 'MONTHLY' and status = 'OPEN' and amount_cents = 0;

alter table benefit force row level security;
alter table charge force row level security;

-- "is not null" explícito: um check de resultado nulo passaria.
alter table charge add constraint charge_benefit_terms_check check (
    case when benefit_id is null then benefit_type is null and benefit_value is null
         else benefit_type is not null and benefit_value is not null
              and (benefit_type = 'PERCENT' and benefit_value between 1 and 100 or benefit_type = 'AMOUNT' and benefit_value >= 0)
    end);
```

- RLS e permissões: as colunas herdam a política e os `grant` da tabela. O papel da aplicação já tem `insert` e `update` em `charge`.
- Sem o `no force`, os `update` não alcançam nenhuma linha e, havendo cobrança com benefício, o check faz a migração falhar em vez de passar calada (testado).
- O que dá para reconstruir: o benefício não editado, por inteiro; o editado depois, só os centavos descontados. O que não dá: a cobrança já reajustada com o benefício errado.
- A migração não grava auditoria, como as anteriores (V115, V127, V128). As canceladas por ela ficam sem autor: a gaveta mostra "Cancelado por —".

### 4.9 Contrato, MSW, telas e seed

- OpenAPI (`docs/openapi.yaml`): só texto; nenhum campo muda.
  - `:4199`, trocar "e, até haver cobrança, nenhuma cobrança é alterada" por "`ADJUST` recalcula as mensalidades em aberto com vencimento de hoje em diante, com o benefício que cada uma guardou ao nascer; a que ficaria em R$ 0,00 é cancelada (RN-PLA-05)";
  - `:4219`, trocar "`studentsAffected` vale 0 até a Sprint 07" por "`studentsAffected` são os alunos com modalidade ativa que estarão neste plano na próxima mensalidade: conta a troca pendente para ele, não conta quem tem troca pendente para outro (RN-PLA-04)";
  - `composition.benefitType` (`:10404`): descrição "Tipo do benefício quando a cobrança foi gerada (`PERCENT` ou `AMOUNT`); nulo sem benefício."
- MSW e tipos do front: nada muda (conferidos `mocks/handlers.ts:5158-5196` e `:1866`, `features/plans/usePlans.ts`, `features/charges/types.ts:94-105`).
- Telas: nenhum arquivo muda. A gaveta mostra só os centavos do benefício, não o tipo (`ChargePanel.tsx:86-104`).
- Seeds: nada muda. As cobranças de `infra/seed/18-cobrancas.sql` e `23-comprovantes.sql` não têm benefício.

Telas que este item pode mudar (só o dado, sem referência visual nova):
- Planos › Editar plano (número de alunos afetados);
- Cobranças e a gaveta da cobrança (canceladas pelo reajuste);
- Em atraso (somem as de R$ 0,00);
- portal › Financeiro (a cancelada aparece no histórico).

### 4.10 Especificação (muda antes do código)

`docs/especificacao/07-planos-e-beneficios.md`:

- RN-PLA-04 (`:21`), hoje: "Troca de plano e reajuste valem a partir da próxima cobrança gerada. O reajuste avisa por e-mail os alunos afetados, com o valor novo e a partir de quando vale."
  Acrescentar: "Afetado é o aluno com modalidade ativa que estará nesse plano na próxima mensalidade: conta quem tem troca pendente para ele e não conta quem tem troca pendente para outro. Quem teve a cobrança já gerada ajustada ou cancelada (RN-PLA-05) também é avisado, e o e-mail diz o que mudou nela. Quem paga recebe um só e-mail por reajuste, mesmo respondendo por mais de um aluno."
- RN-PLA-05 (`:22`), última frase, hoje: "Ajustar recalcula com o benefício que a cobrança já tem; a diferença é cobrada uma vez por reajuste, só da parte que falta, com vencimento em 7 dias."
  Trocar por: "Ajustar recalcula com o benefício que a cobrança já tem, com o tipo e o valor de quando ela foi gerada, mesmo que ele tenha sido editado, vencido ou encerrado depois. A cobrança que ficaria em R$ 0,00 é cancelada, com o motivo "Valor zerado pelo reajuste do plano". A diferença usa o mesmo benefício e é cobrada uma vez por reajuste, só da parte que falta, com vencimento em 7 dias; se nada falta, nada é cobrado nem devolvido. Cobrança em conferência não muda."

`docs/especificacao/10-cobrancas.md`:

- Dados (`:11`): "composição (plano, benefício aplicado, valor final)" vira "composição (plano, benefício aplicado com tipo e valor, desconto, valor final)".
- RN-COB-03 (`:36`), segunda frase, hoje: "A composição fica guardada e não muda se o plano ou o benefício mudarem depois."
  Trocar por: "A composição, com o tipo e o valor do benefício, fica guardada e não muda se o plano ou o benefício mudarem depois; só o ajuste escolhido no reajuste (RN-PLA-05) a refaz, com o mesmo benefício."
- RN-COB-04 (`:37`), acrescentar no fim: "A mensalidade já gerada que um reajuste deixaria em zero é cancelada (RN-PLA-05)."

RN-BEN-04, RF-PLA-03 e RN-COM-11 já estão certas. `docs/auditoria/decisoes-canvas.md` não fala de reajuste.

### 4.11 Quem mais usa, e testes que quebram

Quem cria ou refaz cobrança a partir de plano e benefício:

| Lugar | Grava os campos novos? |
| --- | --- |
| Geração mensal (`MonthlyGeneration.apply`), também usada por "cancelar a próxima" (`cancelNext`) | sim |
| Primeira cobrança (`FirstCharges.insert`) | sim; na taxa, nulos |
| Diferença de reajuste (`Repricing.apply`) | sim, copiados da original |
| Ajuste da aberta (`Repricing.apply`) | lê; não regrava |
| Prévia (`MonthlyGeneration.preview`) e portal (`student/PortalInfo.java:175`) | não gravam cobrança; só usam o valor |
| Troca de plano (`Enrollments.changePlan`) | não toca em cobrança; só grava `next_plan_id` |
| Renegociação (`ChargeActions.renegotiate:288`) e avulsa (`OneOffCharges:82`) | nulos: não têm plano nem benefício e nunca são reajustadas |

Outros usos do que muda:

| O que muda | Quem usa | Efeito |
| --- | --- | --- |
| Colunas de `charge` | `StudentDataExport.java:129`, `PortalFinance.java:119` | nenhum: listam as colunas |
| Situação cancelada | desfazer importação (`V132__import_batch.sql:122-131`) | nenhum: só zera quem tem benefício, e benefício já impede desfazer |
| `Repricing.students` | `Plans.java:111` (`studentsUsing`) | nenhum: continua por `plan_id` |
| `Repricing.apply` e `Result` | só `Plans.applyRepricing` → `PlanWrite.update` | muda junto |
| `cancelLocked(org, actor, …)` | `Enrollments.java:566` | nenhum: só ganha mais um uso |
| `composition.benefitType` | `GET /charges/{id}`; o front não mostra | passa a ser o de quando nasceu |

Testes de hoje que precisam mudar:
- `plan/RepricingIT.charge` (`:68-74`) e `billing/ChargePanelIT.paid` (`:52-54`): gravam `benefit_id` à mão. O check exige `benefit_type` e `benefit_value` junto; copiar do benefício usado.
- `billing/ChargePricingTest` (`:20, 26, 38`): `Composition` tem 2 campos a mais.
- `plan/PlanRateNoticeIT.failureLogsOnlyClass` (`:66-68`): simula falha em `send(...)`; passa a ser em `sendText(any(UUID.class), anyString(), any(), anyString(), anyString())`. As conferências do log ficam iguais.

Continuam valendo sem mudança: `PlanRateNoticeIT.notices` (3 pagadores diferentes, 3 e-mails), `RepricingIT.counts`, `adjust`, `difference` e `allOrNothing`, `PlanWriteIT.impact`, `EmailRegistryIT.registry`.

### 4.12 Riscos

- **Pagamento ao mesmo tempo:** o ajuste e a baixa travam a mesma linha de `charge`. Se a baixa vem antes, a cobrança já não é `OPEN` e o ajuste a pula; se vem depois, abre o caso "sem baixa".
- **Link, Pix ou boleto com o valor antigo:** reproduzido no laboratório com um boleto de R$ 150,00 e reajuste para R$ 160,00. O boleto antigo foi pago, a cobrança continuou aberta e abriu um caso "sem baixa" de R$ 150,00. Já é assim hoje (`PaymentConfirmationsIT`, CA5); o item não piora e agora o e-mail avisa a mudança.
- **Geração ao mesmo tempo que o reajuste:** a geração pode ler o preço antigo, esperar o reajuste terminar e gravar a cobrança com o valor antigo. Já existe hoje; visto só por leitura. Fora do item.
- **Permissão:** quem edita plano já ajusta cobranças sem ter permissão de Cobranças. Agora também cancela a que zerou, como consequência do reajuste.
- **Isolamento:** as consultas alteradas ganham `organization_id`, que hoje falta em `Repricing.apply`, além da RLS. Unidade e alcance continuam conferidos em `plans.get(who, id)`.
- **Cobertura:** o pacote `billing` exige 100% das linhas; cada ramo novo de `Repricing` precisa de IT.
- **Diferença de paga futura:** nenhum caminho do produto cria hoje mensalidade paga de mês futuro (a geração só faz o mês corrente). Provar o CA3 inserindo a paga por SQL, como `RepricingIT.difference`.
- **Mesclagem:** #1186 mexe em `MonthlyGeneration.java:188` e `ChargeActions.java:264,291`, e pode mexer na RN-COB-03; #1179 mexe em `FirstCharges.java:69-71`. São linhas diferentes das deste item.

**Achado à parte, não incluído:** depois do ajuste, o portal mostra o valor novo e continua oferecendo o boleto antigo, com o valor antigo (`student/PortalFinance.java:58-61` não compara valores). Visto no laboratório. Nenhum item do épico cobre; a coordenação decide se vai para a #1187 ou para issue nova.

## 5. Tarefas

Em cada etapa: teste primeiro, ver falhar, corrigir. `IT=` abaixo é o valor de `-Dit.test` neste comando:
`./backend/mvnw -f backend/pom.xml verify -Dtest=NaoExiste -Dsurefire.failIfNoSpecifiedTests=false "-Dit.test=<Classes>" -Djacoco.skip=true`

- [x] T1 (etapa 1): textos da 4.10 na especificação — cobre CA17 — prova: leitura do diff.
- [x] T2 (etapa 2, COB-02): migração; `ChargePricing`, `MonthlyGeneration`, `FirstCharges`; `Repricing` lendo e copiando da cobrança; `ChargeActions.read`; ajustar os testes da 4.11 — cobre CA1 a CA5 e CA16 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest=ChargePricingTest`; `IT=RepricingIT,MonthlyGenerationIT,FirstChargesIT,BillingSchemaIT,ChargePanelIT,ChargeBenefitMigrationIT,EnrollmentConclusionIT,SeedDataIT`; `bash infra/scripts/numeracao.sh`.
  - CA1 em `RepricingIT`, de ponta a ponta: `unit_settings.due_day = 28` (o relógio do teste é 20/10/2026 e a fixture usa dia 10), `transactions.provision(org, () -> generation.runUnit(org, unit))`, `PUT /api/v1/benefits/{id}`, `PUT /plans/{id}`.
  - CA4: ampliar `MonthlyGenerationIT.benefitComposition`, `FirstChargesIT.monthlyFeeAndSecond` e `BillingSchemaIT.checks`.
  - CA16: `billing/ChargeBenefitMigrationIT`, no molde de `payment/CheckoutMigrationIT` (esquema à parte, `target` anterior, dono sem `BYPASSRLS`, `target` novo). Para não montar toda a cadeia de matrícula, inserir com `set session_replication_role = replica` na mesma execução.
- [x] T3 (etapa 3, COB-03): cancelamento da zerada e auditoria — cobre CA6 a CA8 — prova: `IT=RepricingIT,ChargeCancelIT,PlanWriteIT`.
- [x] T4 (etapa 4, COB-09 e COB-10): `nextStudents`, `impact`, `notifyRate` e textos — cobre CA9 a CA15 — prova: `IT=PlanRateNoticeIT,RepricingIT,PlanWriteIT,PlanListIT,PlanSummaryIT,EmailRegistryIT`.
  - Ler o texto do e-mail pelo `Outbox`, como `ChargeNoticeIT.payLink`. O formato de moeda usa espaço não separável depois de "R$": trocar `\u00a0` por espaço antes de comparar.
  - `PlanRateNoticeIT` não tem relógio fixo: nas cobranças, usar o vencimento `BillingFixtures.FAR_DUE` (10/01/2100).
- [x] T5 (etapa 5): textos do OpenAPI (4.9) — cobre CA17 — prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'`.

Front: nenhum arquivo muda, então `lint`, `typecheck` e `vitest` não se aplicam.

## 6. Decisões

- D1 (suposição, do agente): guardar tipo e valor em duas colunas de `charge`. Alternativas: deduzir dos centavos (ambíguo) ou ler da auditoria (frágil).
- D2 (muda o comportamento, do agente; confirmada na aprovação do plano): a zerada é cancelada automaticamente e assinada por **quem reajustou**, com o motivo fixo. A gaveta mostra "Cancelado por Ana em … · motivo: Valor zerado pelo reajuste do plano". Motivo: é o que o sistema já faz quando encerrar a modalidade cancela cobranças (`Enrollments.java:516,556-566`), diz quem causou e não muda tela. Alternativa, se "cancelada pelo sistema" na issue for ao pé da letra: ator `SYSTEM` e, em `ChargePanel.tsx:187`, mostrar "Sistema" quando `canceledBy` é nulo. Isso passa a mudar uma tela.
- D3 (muda o comportamento, do agente): afetado é quem estará no plano na próxima mensalidade. Quem está de saída deixa de ser contado e de receber um aviso que não vale para ele. Alternativa: contar os dois; o e-mail continuaria falso para quem sai.
- D4 (muda o comportamento, do agente): um e-mail por endereço de quem paga, com uma linha por cobrança que mudou. Alternativa: um por aluno, com o nome no assunto; manda mais e-mails com quase o mesmo texto.
- D5 (muda o comportamento, do agente): a mensalidade cancelada por zerar não volta se o plano subir de novo. Motivo: a RN-COB-05 não recria mês cancelado, e quem paga já foi avisado de que não devia nada. Se for preciso cobrar, a gestão lança uma avulsa.
- D6 (mantém o de hoje): diferença zero ou negativa não cobra nem devolve; diferença já criada fica, mesmo que o plano caia depois; cobrança em conferência guarda o valor antigo, também se o comprovante for recusado.
- D7 (suposição, do agente): não corrigir cobranças já reajustadas errado nem refazer auditoria, porque só o staging tem dados, e fictícios. Se já houver dado real quando isto for publicado, falta uma conferência manual das cobranças com benefício editado antes do reajuste.
- D8 (não incluída): frase no e-mail sobre boleto ou Pix com o valor antigo. Só faz sentido em unidade com pagamento online, e o conserto certo é o portal parar de oferecer o boleto antigo (achado à parte).

Aprovação do plano (coordenação do épico, 26/12/2026), que vale sobre as alternativas acima:
- D2: assina quem reajustou, como já é no encerramento de modalidade; `ChargePanel.tsx` não muda.
- D3, D4, D5, D6 e D7: aprovadas como propostas.
- Achado à parte (boleto antigo no portal): registrado na #1187 (PAG-08), fora deste item.
- D2 a D5 mudam comportamento e vão para a descrição do PR.

## Construção

- T1: textos da 4.10 em `docs/especificacao/07-planos-e-beneficios.md` (RN-PLA-04, RN-PLA-05) e `docs/especificacao/10-cobrancas.md` (Dados, RN-COB-03, RN-COB-04). Prova: leitura do diff.
- T2 — arquivos: `V134__charge_benefit_terms.sql`; `billing/ChargePricing`, `MonthlyGeneration`, `FirstCharges`, `Repricing` e `ChargeActions` (Java); os testes abaixo.
  - Falhou antes, pelo motivo certo: CA1 dava `25000 - 25000 = 0` (esperado `25000 - 2500 = 22500`); CA2 dava 22500 (esperado 20000); CA3 não criava a diferença; CA5 devolvia `AMOUNT` (esperado `PERCENT`); CA4 e CA16 falhavam por falta das colunas, do check e da migração.
  - Prova: `./backend/mvnw -f backend/pom.xml test -Dtest=ChargePricingTest` → 3/3. `IT=RepricingIT,MonthlyGenerationIT,FirstChargesIT,BillingSchemaIT,ChargePanelIT,ChargeBenefitMigrationIT,OneOffChargeIT,ChargeRenegotiationIT,EnrollmentConclusionIT,SeedDataIT` → 94/94. `bash infra/scripts/numeracao.sh` → sem repetição.
  - CA1 de ponta a ponta: benefício concedido e editado pela API, mensalidade criada por `MonthlyGeneration.runUnit`, reajuste pela API. O teste não grava `benefit_type` nem `benefit_value`.
  - CA16 roda com dono sem superusuário e sem `BYPASSRLS`, e confere antes que esse dono vê zero cobranças. Contraprova: sem `no force row level security` nas duas tabelas, ou só sem o de `benefit`, a migração quebra em `charge_benefit_terms_check` e o teste falha.
  - No CA16, organização, unidade e aluno são linhas de verdade; só o `insert` de `benefit` dispensa as chaves estrangeiras. A mensalidade zerada é atualizada duas vezes na mesma transação, e aí o PostgreSQL confere de novo as chaves dela: com os pais presentes, o teste prova também essa conferência com o dono restrito.
  - Além da 4.11: `OneOffChargeIT` e `ChargeRenegotiationIT` ganharam a conferência de que avulsa e parcela ficam sem benefício (CA4).
- T3 — arquivos: `billing/Repricing` (recebe `ChargeActions`; `Change` e `Result.canceled`), `plan/Plans.applyRepricing` (passa `AuditActor` e IP), `plan/PlanWrite.update` (`canceledCharges` em `plan.repriced` e `plan.updated`); teste em `RepricingIT`.
  - Falhou antes, pelo motivo certo: a mensalidade ficava aberta em zero (`4000 - 4000 = 0`, situação `OPEN`) e `plan.updated` não tinha `canceledCharges`. CA8 já passava (não regressão).
  - Prova: `IT=RepricingIT,ChargeCancelIT,PlanWriteIT` → 29/29.
  - `RepricingIT.allOrNothing` (CA27) ganhou uma mensalidade que o reajuste zera: a falha no meio do lote desfaz também o cancelamento e a auditoria dele.
  - Correção na 4.4: o plano dizia que `charge.canceled` traz o valor anterior. O teste do CA6 mostrou que não: a auditoria só guarda os campos que mudaram (`AuditSanitizer.diff`), então ficam a situação, o motivo e quem cancelou. O valor de antes fica na própria cobrança (`amount_cents`), e a gaveta o mostra. O sanitizador não muda.
- T4 — arquivos: `billing/Repricing.nextStudents`, `plan/Plans.nextStudents` (no lugar de `studentsAffected`), `plan/PlanWrite` (`update`, `impact`, `notifyRate`, `rateText`), `messages.properties`; testes em `RepricingIT` e `PlanRateNoticeIT`.
  - Falhou antes, pelo motivo certo: o impacto dava 3 (esperado 4); quem entrava no plano não era avisado e quem saía era; quem paga por dois menores recebia dois e-mails iguais, e mais um no mesmo endereço em maiúsculas; nenhum e-mail falava da mensalidade ajustada ou cancelada. No CA15, a falha simulada em `sendText` não acontecia, porque o envio era por `send`.
  - Prova: `IT=PlanRateNoticeIT,RepricingIT,PlanWriteIT,PlanListIT,PlanSummaryIT,EmailRegistryIT` → 48/48.
  - CA9: `studentsUsing` do plano continua 3. O do resumo soma todos os planos da organização e dá 5 no cenário (os 3 do plano e os 2 que ainda estão nos outros); o cálculo dele não mudou.
  - As linhas do e-mail saem em ordem de vencimento e, no mesmo dia, de nome do aluno (o plano não dizia a ordem).
  - `failureLogsOnlyClass`: a falha simulada passou para `sendText`, como previsto na 4.11, e só no endereço de um aluno. Assim o teste prova também que o reajuste fica e que os outros avisos saem.
  - Além dos critérios, `unchangedAmountHasNoLine` prova a linha dos 99% da 4.3: a composição muda, o valor não, e o e-mail não fala dela.
- T5 — `docs/openapi.yaml`, só texto: `PUT /plans/{id}`, `GET /plans/{id}/value-impact` e `composition.benefitType`. Nenhum arquivo do front repete essas descrições. Prova: `./backend/mvnw -f backend/pom.xml test -Dtest='OpenApiContractTest,ContractRoutesTest'` → 7/7.
- Cobertura de `billing` (a regra é 100% das linhas): 919 de 919. Em `Repricing`, 54 de 54 linhas e todos os desvios. Medida com todos os testes de `billing` e de `plan` (185 de integração e 5 unitários), somados às classes que usam o que mudou (4.11): `IT=EnrollmentEndChargesIT,EnrollmentEndIT,PortalFinanceIT,PortalFinanceYearIT,StudentDataExportIT,StudentDataExportAccessIT,StudentsFinancialIT,ImportBatchIT` → 38/38. Só com os testes do pacote faltavam 4 linhas de `Charges.openOfModality`, que este item não muda e que `EnrollmentEndChargesIT` cobre.
- Além do plano, por lerem migração, seed, texto ou ação de auditoria: `TextModelsTest,AuditAreaTest` → 4/4; `IT=MigrationIT,HomologationSeedIT,SeedDataIT` → 51/51.
- Arquivos contáveis: 19 (9 de código, migração e texto; 10 de teste), fora especificação, contrato e este arquivo.
- Para a entrega: `canceledCharges` é campo novo na auditoria do plano. O PR #1156 (item #115, aberto em 26/12/2026) traz `auditoriaCampos.test.ts`, que exige rótulo em `audit.fields` (`pt-BR.json`) para todo campo gravado, e a lista de lá não tem esse. Quem entrar por último na `dev` acrescenta o rótulo (sugestão: "Cobranças Canceladas"), senão esse teste do front falha.
- Não conferido na construção: `mvnw verify` completo (CI), testes do front (nenhum arquivo mudou) e os testes com a `dev` atual mesclada, que a coordenação traz antes do push.

## Verificação

### Rodada 1 — OK — 8d9dcb2a8ee97faf1a68adbe03e0be8ac8c7b354

| Critério | Status | Evidência |
|---|---|---|
| CA1 a CA3 | PASSOU | `RepricingIT`, casos "#1174 CA1", "CA2" e "CA3": a cobrança nasce pela geração mensal e o benefício é editado pela API |
| CA4 | PASSOU | `MonthlyGenerationIT`, `FirstChargesIT`, `OneOffChargeIT`, `ChargeRenegotiationIT` e o check em `BillingSchemaIT` |
| CA5 | PASSOU | `ChargePanelIT`, "#1174 CA5" |
| CA6 a CA9 | PASSOU | `RepricingIT`, "#1174 CA6" a "CA9"; `allOrNothing` desfaz também o cancelamento |
| CA10 a CA15 | PASSOU | `PlanRateNoticeIT`, "#1174 CA10" a "CA15" |
| CA16 | PASSOU | `ChargeBenefitMigrationIT`, com dono sem superusuário e sem `BYPASSRLS` |
| CA17 | PASSOU | leitura do diff das quatro regras e do contrato; `OpenApiContractTest` e `ContractRoutesTest` |

Comando: `./backend/mvnw -f backend/pom.xml verify "-Dit.test=<17 classes do item e vizinhas>" -Djacoco.skip=true` → 268 testes rápidos e 148 de integração, 0 falhas. `bash infra/scripts/numeracao.sh` → sem repetição. A `dev` (`c4eb79c8`) foi trazida antes e não mudou nenhum arquivo do item. Sem mudança no front, então não há visual nem e2e.

Leitura do diff: o cálculo da V134 é o de `Benefits.monthlyValueCents`; os três pontos que gravam cobrança com benefício preenchem as colunas novas; toda consulta nova filtra a organização; o cancelamento usa o mesmo caminho do encerramento de modalidade (trava, motivo e auditoria).

Fora do item: na mesma rodada entrou `PlatformCouponsIT`, e `deactivate` falhou porque o `SeedDataIT` tinha deixado os cupons do seed no banco. A mesma combinação falha igual na `dev` sem este item, e a classe sozinha passa com ele (9 de 9). É teste que depende da ordem; fica registrado na issue técnica de testes.
