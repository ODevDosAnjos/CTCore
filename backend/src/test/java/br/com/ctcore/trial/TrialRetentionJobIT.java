package br.com.ctcore.trial;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.OrganizationBase;
import br.com.ctcore.student.EnrollmentFixtures;
import br.com.ctcore.subscription.OrganizationsInService;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.Mockito;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

/** RN-LGP-07 (issue 1197): o pedido de aula experimental não convertido perde os dados pessoais no prazo da organização. */
class TrialRetentionJobIT extends OrganizationBase {
    static final String PHONE = "21900000155";
    static final OffsetDateTime ASKED = OffsetDateTime.parse("2026-06-10T12:00:00Z");
    /** 6 meses depois, 23:59 da véspera e 00:01 do dia em São Paulo. */
    static final Instant EVE = Instant.parse("2026-12-10T02:59:00Z");
    static final Instant DUE = Instant.parse("2026-12-10T03:01:00Z");

    @Autowired JdbcClient jdbc;
    @Autowired OrganizationTransactions transactions;
    @Autowired AuditService audit;
    @Autowired OrganizationsInService organizations;

    final JdbcTemplate db = adminJdbc();
    final ListAppender<ILoggingEvent> logs = new ListAppender<>();

    @BeforeEach
    void capture() {
        logs.start();
        ((Logger) LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME)).addAppender(logs);
    }

    @AfterEach
    void release() {
        ((Logger) LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME)).detachAppender(logs);
    }

    private int run(Instant now) {
        return run(now, audit);
    }

    private int run(Instant now, AuditService service) {
        return new TrialRetentionJob(organizations, transactions, jdbc, service, Clock.fixed(now, ZoneOffset.UTC)).runOnce();
    }

    private UUID request(Tenant t) {
        return request(t, "RECEIVED", ASKED);
    }

    private UUID request(Tenant t, String status, OffsetDateTime at) {
        UUID id = UUID.randomUUID();
        db.update("insert into trial_request (id, organization_id, unit_id, contact_name, phone, child_name, child_age, periods, message, source, status, privacy_version, "
                + "privacy_accepted_at, created_at) values (?, ?, ?, 'Visitante Sintético', ?, 'Criança Sintética', 9, array['EVENING'], 'Mensagem fictícia', 'LINK', ?, 1, ?, ?)",
                id, t.orgId(), t.unitId(), PHONE, status, at, at);
        return id;
    }

    /** A linha inteira, para provar que nada mudou. */
    private String row(UUID id) {
        return db.queryForObject("select to_jsonb(t)::text from trial_request t where id = ?", String.class, id);
    }

    private boolean anonymized(UUID id) {
        return db.queryForObject("select anonymized_at is not null and contact_name is null and phone is null and child_name is null and child_age is null and message is null "
                + "from trial_request where id = ?", Boolean.class, id);
    }

    private int audited(Tenant t) {
        return db.queryForObject("select count(*) from audit_log where organization_id = ? and action = 'trial_request.anonymized'", Integer.class, t.orgId());
    }

    private void months(Tenant t, int months) {
        db.update("update organization_settings set trial_retention_months = ? where organization_id = ?", months, t.orgId());
    }

    private UUID student(JdbcTemplate on, Tenant t, String phone) {
        UUID id = UUID.randomUUID();
        on.update("insert into student (id, organization_id, registered_unit_id, name, name_key, birth_date, postal_code, street, number, district, city, state, phone) "
                + "values (?, ?, ?, 'Aluno Sintético', 'aluno sintetico', date '1990-01-01', '01001000', 'Rua', '1', 'Bairro', 'Cidade', 'SP', ?)", id, t.orgId(), t.unitId(), phone);
        return id;
    }

    private void enroll(JdbcTemplate on, Tenant t, UUID student, OffsetDateTime at) {
        EnrollmentFixtures.enroll(on, t.orgId(), student, t.unitId(), "ACTIVE", 0, null);
        on.update("update enrollment_modality set started_at = ? where student_id = ?", at, student);
    }

    @Test
    @DisplayName("CA1, CA2: às 23:59 da véspera na unidade nada muda; no dia saem só os dados pessoais, com a hora da rodada")
    void dueOnTheUnitDate() {
        var t = tenant();
        UUID id = request(t);
        String before = row(id);
        assertThat(run(EVE)).isZero();
        assertThat(row(id)).isEqualTo(before);
        assertThat(audited(t)).isZero();

        assertThat(run(DUE)).isEqualTo(1);
        assertThat(anonymized(id)).isTrue();
        assertThat(db.queryForObject("select anonymized_at from trial_request where id = ?", OffsetDateTime.class, id).toInstant()).isEqualTo(DUE);
        assertThat(db.queryForObject("select (?::jsonb - k) = (to_jsonb(r) - k) from trial_request r, "
                + "(select array['contact_name', 'phone', 'child_name', 'child_age', 'message', 'anonymized_at'] as k) x where r.id = ?", Boolean.class, before, id)).isTrue();
    }

    @Test
    @DisplayName("RN-ORG-18: com a página de aula experimental desligada, o pedido antigo fica guardado até o prazo e a limpeza continua rodando")
    void runsWithThePageOff() {
        var t = tenant();
        assertThat(db.queryForObject("select trial_link_enabled from unit_settings where unit_id = ?", Boolean.class, t.unitId())).isFalse();
        UUID id = request(t);
        String before = row(id);
        assertThat(run(EVE)).isZero();
        assertThat(row(id)).isEqualTo(before);
        assertThat(run(DUE)).isEqualTo(1);
        assertThat(anonymized(id)).isTrue();
    }

    @Test
    @DisplayName("CA2: meses de calendário: o pedido de 31/08 com 6 meses vence em 28/02")
    void calendarMonths() {
        var t = tenant();
        UUID id = request(t, "RECEIVED", OffsetDateTime.parse("2026-08-31T12:00:00Z"));
        assertThat(run(Instant.parse("2027-02-28T02:59:00Z"))).isZero();
        assertThat(run(Instant.parse("2027-02-28T03:01:00Z"))).isEqualTo(1);
        assertThat(anonymized(id)).isTrue();
    }

    @Test
    @DisplayName("CA3: cada organização usa o próprio prazo, e nenhuma linha da outra é tocada")
    void ownTerm() {
        var a = tenant();
        var b = tenant();
        months(a, 1);
        months(b, 12);
        UUID mine = request(a), other = request(b);
        String before = row(other);
        assertThat(run(Instant.parse("2026-07-10T02:59:00Z"))).isZero();
        assertThat(run(Instant.parse("2026-07-10T03:01:00Z"))).isEqualTo(1);
        assertThat(anonymized(mine)).isTrue();
        assertThat(row(other)).isEqualTo(before);
        assertThat(audited(b)).isZero();
        assertThat(run(Instant.parse("2027-06-10T03:01:00Z"))).isEqualTo(1);
        assertThat(anonymized(other)).isTrue();
    }

    @Test
    @DisplayName("Prazo ausente, nulo, zero ou negativo não anonimiza ninguém, e não atrapalha a organização com prazo válido")
    void invalidTerm() {
        var missing = tenant();
        var nothing = tenant();
        var zero = tenant();
        var negative = tenant();
        var valid = tenant();
        List<UUID> kept = List.of(request(missing), request(nothing), request(zero), request(negative));
        UUID due = request(valid);
        List<String> before = kept.stream().map(this::row).toList();
        // O banco já recusa nulo, zero e negativo: as travas saem só neste teste, para provar a condição da rotina.
        db.execute("alter table organization_settings alter column trial_retention_months drop not null, drop constraint organization_settings_trial_retention_months_check");
        try {
            db.update("delete from organization_settings where organization_id = ?", missing.orgId());
            db.update("update organization_settings set trial_retention_months = null where organization_id = ?", nothing.orgId());
            months(zero, 0);
            months(negative, -6);
            assertThat(run(Instant.parse("2036-12-10T12:00:00Z"))).isEqualTo(1);
        } finally {
            db.update("delete from organization_settings where trial_retention_months is null or trial_retention_months <= 0");
            db.execute("alter table organization_settings alter column trial_retention_months set not null, "
                    + "add constraint organization_settings_trial_retention_months_check check (trial_retention_months > 0)");
        }
        assertThat(kept.stream().map(this::row).toList()).isEqualTo(before);
        assertThat(anonymized(due)).isTrue();
        assertThat(logs.list).noneMatch(e -> e.getFormattedMessage().contains("trial retention failed"));
    }

    @Test
    @DisplayName("CA4: só as situações da lista: aula marcada, realizada, falta e matrícula ficam")
    void onlyListedSituations() {
        var t = tenant();
        for (String status : List.of("SCHEDULED", "CONFIRMED", "DONE", "NO_SHOW", "ENROLLED")) {
            UUID id = request(t, status, ASKED);
            String before = row(id);
            assertThat(run(DUE)).as(status).isZero();
            assertThat(row(id)).as(status).isEqualTo(before);
        }
        UUID noResponse = request(t, "NO_RESPONSE", ASKED), canceled = request(t, "CANCELED", ASKED);
        assertThat(run(DUE)).isEqualTo(2);
        assertThat(anonymized(noResponse)).isTrue();
        assertThat(anonymized(canceled)).isTrue();
    }

    @Test
    @DisplayName("CA5: a matrícula com o mesmo celular até o 60º dia protege, até o aluno ser anonimizado")
    void enrollmentWithTheSamePhoneProtects() {
        var t = tenant();
        UUID id = request(t);
        UUID student = student(db, t, PHONE);
        enroll(db, t, student, ASKED.plusDays(60));
        String before = row(id);
        assertThat(run(DUE)).isZero();
        assertThat(row(id)).isEqualTo(before);

        db.update("update student set anonymized_at = now(), phone = null where id = ?", student);
        assertThat(run(DUE)).isEqualTo(1);
        assertThat(anonymized(id)).isTrue();
    }

    @Test
    @DisplayName("CA5: o celular do responsável, cadastrado ou ainda pendente, também protege")
    void guardianPhoneProtects() {
        var linked = tenant();
        var pending = tenant();
        UUID first = request(linked), second = request(pending);
        UUID child = student(db, linked, null), account = UUID.randomUUID(), guardian = UUID.randomUUID();
        db.update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", account, account + "@example.com");
        db.update("insert into guardian (id, organization_id, account_id, name, cpf, phone) values (?, ?, ?, 'Responsável Sintético', '52998224725', ?)", guardian, linked.orgId(), account, PHONE);
        db.update("insert into student_guardian (organization_id, student_id, guardian_id, financial) values (?, ?, ?, true)", linked.orgId(), child, guardian);
        enroll(db, linked, child, ASKED.plusDays(10));
        UUID other = student(db, pending, null);
        db.update("update student set pending_guardian_name = 'Responsável Sintético', pending_guardian_phone = ? where id = ?", PHONE, other);
        enroll(db, pending, other, ASKED.plusDays(10));
        assertThat(run(DUE)).isZero();
        assertThat(anonymized(first)).isFalse();
        assertThat(anonymized(second)).isFalse();
    }

    @Test
    @DisplayName("CA5: não protegem a matrícula depois do 60º dia, a anterior ao pedido, a de outro celular nem a de outra organização")
    void otherEnrollmentsDoNotProtect() {
        var late = tenant();
        var earlier = tenant();
        var otherPhone = tenant();
        var alone = tenant();
        var neighbor = tenant();
        List<UUID> due = List.of(request(late), request(earlier), request(otherPhone), request(alone));
        enroll(db, late, student(db, late, PHONE), ASKED.plusDays(61));
        enroll(db, earlier, student(db, earlier, PHONE), ASKED.minusDays(1));
        enroll(db, otherPhone, student(db, otherPhone, "21900000199"), ASKED.plusDays(1));
        enroll(db, neighbor, student(db, neighbor, PHONE), ASKED.plusDays(1));
        assertThat(run(DUE)).isEqualTo(4);
        assertThat(due).allMatch(this::anonymized);
    }

    @Test
    @DisplayName("CA6: organização suspensa ou encerrada não é tocada; de volta ao serviço, a rodada seguinte alcança o vencido")
    void outOfService() {
        var suspended = tenant();
        var closed = tenant();
        String insert = "insert into subscription (organization_id, status, cycle_start, cycle_end, cycle_anchor_day, activated_at, status_changed_at, %s) "
                + "values (?, 'ACTIVE', date '2026-01-01', date '2026-02-01', 1, timestamptz '2026-01-01 12:00Z', timestamptz '2026-01-01 12:00Z', timestamptz '2020-01-01 12:00Z')";
        db.update(insert.formatted("suspended_at"), suspended.orgId());
        db.update(insert.formatted("canceled_at"), closed.orgId());
        UUID first = request(suspended), second = request(closed);
        String before = row(second);
        assertThat(run(DUE)).isZero();
        assertThat(anonymized(first)).isFalse();

        db.update("update subscription set suspended_at = null where organization_id = ?", suspended.orgId());
        assertThat(run(DUE)).isEqualTo(1);
        assertThat(anonymized(first)).isTrue();
        assertThat(row(second)).isEqualTo(before);
    }

    @Test
    @DisplayName("CA7: repetir não muda nem audita de novo, e o banco recusa dado pessoal na linha anonimizada e pedido novo sem nome ou celular")
    void idempotentAndGuardedByTheDatabase() {
        var t = tenant();
        UUID id = request(t);
        run(DUE);
        String after = row(id);
        assertThat(run(DUE.plusSeconds(86_400))).isZero();
        assertThat(row(id)).isEqualTo(after);
        assertThat(audited(t)).isEqualTo(1);

        for (String set : List.of("contact_name = 'Visitante'", "phone = '" + PHONE + "'", "child_name = 'Criança', child_age = 9", "message = 'x'")) {
            assertThatThrownBy(() -> db.update("update trial_request set " + set + " where id = ?", id)).as(set).isInstanceOf(DataIntegrityViolationException.class);
        }
        UUID open = request(t);
        for (String column : List.of("contact_name", "phone")) {
            assertThatThrownBy(() -> db.update("update trial_request set " + column + " = null where id = ?", open)).as(column).isInstanceOf(DataIntegrityViolationException.class);
        }
    }

    @Test
    @DisplayName("CA8: um registro de sistema por pedido, só com os identificadores, e nada pessoal no log")
    void auditsIdentifiersOnly() {
        var t = tenant();
        UUID a = request(t), b = request(t);
        assertThat(run(DUE)).isEqualTo(2);
        var rows = db.queryForList("select to_jsonb(l)::text as all_, actor_type, entity_id, unit_id, before_data, after_data from audit_log l where organization_id = ? "
                + "and action = 'trial_request.anonymized'", t.orgId());
        assertThat(rows).extracting(r -> r.get("entity_id")).containsExactlyInAnyOrder(a.toString(), b.toString());
        assertThat(rows).allSatisfy(r -> {
            assertThat(r.get("actor_type")).isEqualTo("SYSTEM");
            assertThat(r.get("unit_id")).isEqualTo(t.unitId());
            assertThat(r.get("before_data")).isNull();
            assertThat(r.get("after_data")).isNull();
            assertThat(r.get("all_").toString()).doesNotContain(PHONE, "Visitante", "Criança", "Mensagem");
        });
        assertThat(logs.list).noneMatch(e -> e.getFormattedMessage().contains(PHONE) || e.getFormattedMessage().contains("Visitante"));
    }

    @Test
    @DisplayName("CA9: a falha no segundo pedido desfaz a organização inteira, as outras seguem, e a rodada seguinte resolve")
    void failureIsolatedByOrganization() {
        var bad = tenant();
        var before = tenant();
        var after = tenant();
        UUID first = request(bad), second = request(bad);
        List<UUID> others = List.of(request(before), request(after));
        List<String> intact = List.of(row(first), row(second));
        AuditService flaky = Mockito.mock(AuditService.class);
        int[] seen = {0};
        Mockito.doAnswer(i -> {
            AuditEntry entry = i.getArgument(0);
            if (bad.unitId().equals(entry.unitId()) && ++seen[0] == 2) throw new IllegalStateException("falha " + PHONE);
            audit.record(entry);
            return null;
        }).when(flaky).record(Mockito.any());
        assertThat(run(DUE, flaky)).isEqualTo(2);
        assertThat(others).allMatch(this::anonymized);
        assertThat(List.of(row(first), row(second))).isEqualTo(intact);
        assertThat(audited(bad)).isZero();
        assertThat(logs.list).anySatisfy(e -> assertThat(e.getFormattedMessage()).contains("trial retention failed org=" + bad.orgId()).contains("cause=IllegalStateException"));
        assertThat(logs.list).noneMatch(e -> e.getFormattedMessage().contains(PHONE) || e.getThrowableProxy() != null);

        assertThat(run(DUE)).isEqualTo(2);
        assertThat(audited(bad)).isEqualTo(2);
    }

    @ParameterizedTest(name = "{0}")
    @ValueSource(strings = {"situação", "matrícula com o mesmo celular"})
    @DisplayName("Corrida: a conversão salva enquanto a rotina espera a linha é vista pelo update, e o pedido fica inteiro")
    void conversionInTheSameInstant(String kind) throws Exception {
        var t = tenant();
        UUID id = request(t);
        concurrently(id, conversion -> {
            if (kind.equals("situação")) {
                conversion.update("update trial_request set status = 'ENROLLED' where id = ?", id);
            } else {
                enroll(conversion, t, student(conversion, t, PHONE), ASKED.plusDays(5));
            }
        });
        assertThat(anonymized(id)).isFalse();
        assertThat(db.queryForObject("select phone from trial_request where id = ?", String.class, id)).isEqualTo(PHONE);
        assertThat(audited(t)).isZero();
    }

    /** Trava a linha e faz o trabalho numa transação aberta, começa a rotina, espera ela parar na trava e só então confirma. */
    private void concurrently(UUID id, Consumer<JdbcTemplate> work) throws Exception {
        var source = new SingleConnectionDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword(), true);
        var pool = Executors.newSingleThreadExecutor();
        try {
            var conversion = new JdbcTemplate(source);
            conversion.execute("begin");
            conversion.queryForList("select id from trial_request where id = ? for update", id);
            work.accept(conversion);
            Future<Integer> running = pool.submit(() -> run(DUE));
            long limit = System.nanoTime() + TimeUnit.SECONDS.toNanos(20);
            while (db.queryForObject("select count(*) from pg_stat_activity where usename = 'ctcore_app' and wait_event_type = 'Lock'", Integer.class) == 0) {
                assertThat(running.isDone()).as("a rotina devia esperar a linha").isFalse();
                assertThat(System.nanoTime()).as("a rotina não chegou à trava").isLessThan(limit);
                Thread.sleep(20);
            }
            conversion.execute("commit");
            assertThat(running.get(20, TimeUnit.SECONDS)).isZero();
        } finally {
            source.destroy();
            pool.shutdownNow();
        }
    }
}
