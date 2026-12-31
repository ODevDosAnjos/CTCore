package br.com.ctcore.payable;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.spy;

import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.permission.Permissions;
import br.com.ctcore.storage.FileStorage;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;

/** RN-CPG-03 (CA9, CA10, CA11): a tarefa diária cria a conta do mês corrente (data da unidade) das cadeias ativas, uma vez só, com relógio fixo. */
class PayableGenerationJobIT extends PayableBase {
    @Autowired JdbcClient jdbc;
    @Autowired OrganizationTransactions transactions;
    @Autowired Permissions permissions;
    @Autowired FileStorage storage;
    @Autowired ScopedAudit audit;
    @Autowired br.com.ctcore.features.AcademyFunctions functions;

    private RecurringPayables recurring(String instant) {
        var clock = Clock.fixed(Instant.parse(instant), ZoneOffset.UTC);
        return new RecurringPayables(jdbc, new Payables(jdbc, transactions, permissions, storage, clock), audit);
    }

    private PayableGenerationJob job(String instant) {
        return new PayableGenerationJob(transactions, jdbc, recurring(instant), functions);
    }

    private List<Map<String, Object>> chain(UUID first) {
        return adminJdbc().queryForList("select * from payable where recurrence_id = (select recurrence_id from payable where id = ?) order by due_on", first);
    }

    @Test
    @DisplayName("RN-CPG-03 D3: a tarefa roda todo dia às 02:00 de Brasília com trava")
    void schedule() throws Exception {
        var scheduled = PayableGenerationJob.class.getMethod("run").getAnnotation(org.springframework.scheduling.annotation.Scheduled.class);
        assertThat(scheduled.cron()).isEqualTo("0 0 2 * * *");
        assertThat(scheduled.zone()).isEqualTo("America/Sao_Paulo");
        assertThat(PayableGenerationJob.class.getMethod("run").getAnnotation(net.javacrumbs.shedlock.spring.annotation.SchedulerLock.class).name()).isEqualTo("payable-monthly-generation");
        job("2026-12-01T12:00:00Z").run();
    }

    @Test
    @DisplayName("CA9, CA20: a fixa de 05/11 gera a de 05/12 com o mesmo valor, categoria, professor e observação, ligada à anterior; rodar de novo, ou duas ao mesmo tempo, não cria outra")
    void fixed() throws Exception {
        var t = tenant();
        UUID teacher = teacher(t, "ACTIVE");
        UUID last = payable(t, "FIXED", 150000L, "2026-11-05", "PAYABLE");
        adminJdbc().update("update payable set category = 'TEACHER_PAY', teacher_id = ?, observation = 'Contrato anual' where id = ?", teacher, last);
        var job = job("2026-12-01T12:00:00Z");

        assertThat(job.runOnce()).isEqualTo(1);
        var rows = chain(last);
        assertThat(rows).hasSize(2);
        var created = rows.get(1);
        assertThat(created.get("due_on").toString()).isEqualTo("2026-12-05");
        assertThat(created.get("amount_cents")).isEqualTo(150000L);
        assertThat(created.get("status")).isEqualTo("PAYABLE");
        assertThat(created.get("category")).isEqualTo("TEACHER_PAY");
        assertThat(created.get("teacher_id")).isEqualTo(teacher);
        assertThat(created.get("observation")).isEqualTo("Contrato anual");
        assertThat(created.get("source_payable_id")).isEqualTo(last);
        assertThat(created.get("recurrence_active")).isEqualTo(true);
        assertThat(created.get("created_by_account_id")).isNull();
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'payable.generated' and actor_type = 'SYSTEM' and unit_id = ?", t.orgId(), t.unitId())).isEqualTo(1);

        assertThat(job.runOnce()).isZero();
        assertThat(job("2026-12-20T12:00:00Z").runOnce()).isZero();
        assertThatThrownBy(() -> adminJdbc().update("insert into payable (id, organization_id, unit_id, description, category, amount_cents, due_on, due_day, kind, recurrence_id, source_payable_id) "
                + "select ?, organization_id, unit_id, description, 'RENT', 1, due_on, due_day, kind, recurrence_id, source_payable_id from payable where id = ?", UUID.randomUUID(), created.get("id")))
                .isInstanceOf(DataIntegrityViolationException.class);

        UUID other = payable(t, "FIXED", 100L, "2026-11-10", "PAYABLE");
        var start = new CountDownLatch(1);
        var pool = Executors.newFixedThreadPool(2);
        try {
            List<Future<Integer>> futures = new ArrayList<>();
            for (int i = 0; i < 2; i++) futures.add(pool.submit(() -> {
                start.await();
                return job.runOnce();
            }));
            start.countDown();
            int total = 0;
            for (var f : futures) total += f.get();
            assertThat(total).isEqualTo(1);
        } finally {
            pool.shutdownNow();
        }
        assertThat(chain(other)).hasSize(2);
    }

    @Test
    @DisplayName("CA10: a variável nasce sem valor e com o valor anterior de referência (herda a referência se a anterior ficou sem valor); o dia 31 cai no último dia do mês curto e volta ao 31")
    void variableAndLastDay() throws Exception {
        var t = tenant();
        UUID variable = payable(t, "VARIABLE", 80000L, "2026-11-05", "PAID");
        assertThat(job("2026-12-01T12:00:00Z").runOnce()).isEqualTo(1);
        var december = chain(variable).get(1);
        assertThat(december.get("amount_cents")).isNull();
        assertThat(december.get("reference_amount_cents")).isEqualTo(80000L);
        assertThat(december.get("kind")).isEqualTo("VARIABLE");
        assertThat(job("2027-01-10T12:00:00Z").runOnce()).isEqualTo(1);
        assertThat(chain(variable).get(2).get("reference_amount_cents")).isEqualTo(80000L);
        assertThat(chain(variable).get(2).get("amount_cents")).isNull();

        UUID thirtyFirst = payable(t, "FIXED", 500L, "2026-10-31", "PAYABLE");
        job("2026-11-10T12:00:00Z").runOnce();
        job("2026-12-10T12:00:00Z").runOnce();
        assertThat(chain(thirtyFirst).stream().map(r -> r.get("due_on").toString()).toList()).containsExactly("2026-10-31", "2026-11-30", "2026-12-31");
    }

    @Test
    @DisplayName("RN-CPG-03 #1198 CA10, CA11: editar a conta de 28/02 sem mudar o vencimento mantém o dia 31 das seguintes; mudar o vencimento muda o dia")
    void editKeepsTheDay() throws Exception {
        var t = tenant();
        var who = staff(t, br.com.ctcore.identity.Role.COORDINATOR);
        UUID first = payable(t, "FIXED", 500L, "2027-01-31", "PAYABLE");
        assertThat(job("2027-02-01T12:00:00Z").runOnce()).isEqualTo(1);
        var edit = body(t);
        edit.put("dueOn", "2027-02-28");
        edit.put("observation", "Só a observação");
        ok(send(org.springframework.http.HttpMethod.PUT, "/" + chain(first).get(1).get("id"), edit, who), 200);
        assertThat(job("2027-03-01T12:00:00Z").runOnce()).isEqualTo(1);
        assertThat(chain(first).get(2).get("due_on").toString()).isEqualTo("2027-03-31");

        edit.put("dueOn", "2027-03-15");
        ok(send(org.springframework.http.HttpMethod.PUT, "/" + chain(first).get(2).get("id"), edit, who), 200);
        assertThat(job("2027-04-01T12:00:00Z").runOnce()).isEqualTo(1);
        assertThat(chain(first).get(3).get("due_on").toString()).isEqualTo("2027-04-15");
    }

    @Test
    @DisplayName("CA11: a geração segue a data da unidade (23h30 do dia 30 em Brasília ainda é novembro); única, parada, mês futuro e unidade inativa não geram; meses pulados geram só o corrente (setembro vira novembro, depois dezembro)")
    void unitDate() throws Exception {
        var t = tenant();
        var utc = tenant();
        adminJdbc().update("update unit set timezone = 'UTC' where id = ?", utc.unitId());
        UUID inSaoPaulo = payable(t, "FIXED", 100L, "2026-11-05", "PAYABLE");
        UUID inUtc = payable(utc, "FIXED", 100L, "2026-11-05", "PAYABLE");
        UUID once = payable(t, "ONE_TIME", 100L, "2026-11-05", "PAYABLE");
        UUID future = payable(t, "FIXED", 100L, "2026-12-20", "PAYABLE");
        UUID stopped = payable(t, "FIXED", 100L, "2026-11-05", "PAYABLE");
        adminJdbc().update("update payable set recurrence_active = false where id = ?", stopped);
        UUID skipped = payable(t, "FIXED", 100L, "2026-09-05", "CANCELED");

        // 01/12 02:30 UTC = 30/11 23:30 em Brasília: a unidade de Brasília ainda está em novembro; a em UTC já está em dezembro.
        assertThat(job("2026-12-01T02:30:00Z").runOnce()).isEqualTo(2);
        assertThat(chain(inSaoPaulo)).hasSize(1);
        assertThat(chain(inUtc)).hasSize(2);
        assertThat(count("select count(*) from payable where source_payable_id = ?", once)).isZero();
        assertThat(chain(future)).hasSize(1);
        assertThat(chain(stopped)).hasSize(1);
        assertThat(chain(skipped)).hasSize(2);
        assertThat(chain(skipped).get(1).get("due_on").toString()).isEqualTo("2026-11-05");

        assertThat(job("2026-12-01T12:00:00Z").runOnce()).isEqualTo(2);
        assertThat(chain(inSaoPaulo)).hasSize(2);
        assertThat(chain(skipped)).hasSize(3);

        adminJdbc().update("update unit set active = false where id = ?", t.unitId());
        UUID inactive = payable(t, "FIXED", 100L, "2026-11-05", "PAYABLE");
        assertThat(job("2026-12-01T12:00:00Z").runOnce()).isZero();
        assertThat(chain(inactive)).hasSize(1);
    }

    @Test
    @DisplayName("RN-CPG-07: desfazer e pagar de novo não cria conta nem muda a do mês seguinte, na fixa e na variável; sem sucessora, nasce uma só")
    void undoneAndPaidAgain() throws Exception {
        var t = tenant();
        var who = staff(t, br.com.ctcore.identity.Role.COORDINATOR);
        UUID fixed = payable(t, "FIXED", 500L, "2026-11-05", "PAYABLE");
        UUID variable = payable(t, "VARIABLE", 800L, "2026-11-05", "PAYABLE");
        for (UUID id : new UUID[] {fixed, variable}) ok(pay(id, "2026-11-05", "PIX", null, who), 200);
        assertThat(job("2026-12-01T12:00:00Z").runOnce()).isEqualTo(2);
        var next = List.of(chain(fixed).get(1), chain(variable).get(1));

        for (UUID id : new UUID[] {fixed, variable}) {
            undo(id, who);
            assertThat(job("2026-12-02T12:00:00Z").runOnce()).isZero();
            ok(pay(id, "2026-12-08", "CASH", null, who), 200);
        }
        assertThat(job("2026-12-09T12:00:00Z").runOnce()).isZero();
        assertThat(chain(fixed)).hasSize(2);
        assertThat(chain(variable)).hasSize(2);
        assertThat(List.of(chain(fixed).get(1), chain(variable).get(1))).isEqualTo(next);

        UUID alone = payable(t, "FIXED", 100L, "2026-11-10", "PAYABLE");
        ok(pay(alone, "2026-11-10", "PIX", null, who), 200);
        undo(alone, who);
        ok(pay(alone, "2026-12-08", "PIX", null, who), 200);
        assertThat(job("2026-12-09T12:00:00Z").runOnce()).isEqualTo(1);
        assertThat(job("2026-12-09T12:00:00Z").runOnce()).isZero();
        assertThat(chain(alone)).hasSize(2);
    }

    private void undo(UUID id, br.com.ctcore.identity.AccountPrincipal who) throws Exception {
        var paidAt = ok(send(org.springframework.http.HttpMethod.GET, "/" + id, null, who), 200).get("paidAt").asText();
        ok(send(org.springframework.http.HttpMethod.POST, "/" + id + "/undo-payment", Map.of("paidAt", paidAt, "reason", "PAID_WRONG_DATE_OR_METHOD"), who), 200);
    }

    @Test
    @DisplayName("CA11: a falha de uma unidade vai para o log e não impede as outras")
    void failureIsolated() {
        var good = tenant();
        var bad = tenant();
        UUID goodRow = payable(good, "FIXED", 100L, "2026-11-05", "PAYABLE");
        UUID badRow = payable(bad, "FIXED", 100L, "2026-11-05", "PAYABLE");
        var recurring = spy(recurring("2026-12-01T12:00:00Z"));
        doThrow(new IllegalStateException("falha sintética")).when(recurring).runUnit(eq(bad.orgId()), eq(bad.unitId()));

        assertThat(new PayableGenerationJob(transactions, jdbc, recurring, functions).runOnce()).isEqualTo(1);
        assertThat(chain(goodRow)).hasSize(2);
        assertThat(chain(badRow)).hasSize(1);
    }
}
