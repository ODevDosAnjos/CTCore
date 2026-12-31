package br.com.ctcore.platform;

import br.com.ctcore.db.PostgresIT;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.PlatformStaff;
import br.com.ctcore.monitoring.OperationalMetrics;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;

/** Apoio da issue 135: dados de várias organizações gravados pelo administrador do banco (sem FK onde o teste não precisa dela) e a leitura pelo papel do servidor. */
abstract class PlatformBase extends PostgresIT {
    /** 2026-12-16, meio-dia em Brasília. */
    static final String NOW = "2026-12-16T15:00:00Z";

    @Autowired JdbcClient jdbc;
    @Autowired PlatformStaff staff;
    @Autowired OperationalMetrics metrics;
    @Autowired br.com.ctcore.home.GettingStarted gettingStarted;
    final JdbcTemplate admin = adminJdbc();
    UUID owner;

    @BeforeEach
    void platformSetup() {
        clean();
        owner = UUID.randomUUID();
        admin.update("insert into account (id, email, name, status) values (?, 'dono@ctcore.test', 'Dono', 'ACTIVE')", owner);
        admin.update("insert into platform_staff (account_id, role) values (?, 'OWNER')", owner);
    }

    @AfterEach
    void clean() {
        truncateAll();
    }

    PlatformOverview.View read(String instant) {
        return new PlatformOverview(jdbc, Clock.fixed(Instant.parse(instant), ZoneOffset.UTC), staff, metrics).read(principal(owner));
    }

    PlatformOverview.View read() {
        return read(NOW);
    }

    static AccountPrincipal principal(UUID account) {
        return new AccountPrincipal(account, UUID.randomUUID(), null, null, null, Set.of());
    }

    UUID org(String name, String joinedAt) {
        UUID id = UUID.randomUUID();
        admin.update("insert into organization (id, name, joined_at) values (?, ?, ?::timestamptz)", id, name, joinedAt);
        return id;
    }

    void subscription(UUID org, String status, String canceledAt) {
        admin.update("insert into subscription (organization_id, status, cycle_start, cycle_end, cycle_anchor_day, status_changed_at, canceled_at) "
                + "values (?, ?, date '2026-12-01', date '2027-01-01', 1, now(), ?::timestamptz)", org, status, canceledAt);
    }

    void invoice(UUID org, String due, long cents, String status, String paidAt) {
        admin.update("insert into subscription_invoice (organization_id, cycle_start, cycle_end, due_date, base_cents, seats, seat_unit_cents, seats_cents, total_cents, status, paid_at) "
                + "values (?, ?::date, ?::date + 28, ?::date, ?, 0, 0, 0, ?, ?, ?::timestamptz)", org, due, due, due, cents, cents, status, paidAt);
    }

    /** Insere sem conferir chave estrangeira (a função só olha as colunas que o teste preenche). */
    void raw(String sql, Object... args) {
        admin.execute((java.sql.Connection c) -> {
            try (var s = c.createStatement()) {
                s.execute("set session_replication_role = replica");
            }
            try (var p = c.prepareStatement(sql)) {
                for (int i = 0; i < args.length; i++) p.setObject(i + 1, args[i]);
                p.executeUpdate();
            } finally {
                try (var s = c.createStatement()) {
                    s.execute("set session_replication_role = origin");
                }
            }
            return null;
        });
    }

    /** Pagamento em dobro de uma fatura da plataforma: dinheiro a devolver enquanto está APPROVED. */
    void duplicate(UUID org, String status) {
        raw("insert into provider_payment (provider_payment_id, reference, organization_id, method, status, amount_cents, duplicate, updated_at) "
                + "values (?, ?, ?, 'PIX', ?, 15000, true, '2026-12-16T12:00:00Z'::timestamptz)", "dobro-" + UUID.randomUUID(), UUID.randomUUID(), org, status);
    }

    PlatformOrganizations.OrganizationList list(String instant, String q, String filter, String sort, Integer page, Integer size) {
        return new PlatformOrganizations(jdbc, Clock.fixed(Instant.parse(instant), ZoneOffset.UTC), staff, gettingStarted).list(principal(owner), q, filter, sort, page, size);
    }

    PlatformOrganizations.OrganizationList list(String filter) {
        return list(NOW, null, filter, null, null, null);
    }

    PlatformOrganizations.Detail detail(String instant, UUID id) {
        return new PlatformOrganizations(jdbc, Clock.fixed(Instant.parse(instant), ZoneOffset.UTC), staff, gettingStarted).detail(principal(owner), id);
    }

    PlatformOrganizations.Detail detail(UUID id) {
        return detail(NOW, id);
    }

    /** Conta com vínculo em {@code org} e as unidades dadas (vínculo de unidade só quando há unidade). */
    UUID person(UUID org, String name, String role, String status, UUID... units) {
        UUID account = UUID.randomUUID(), link = UUID.randomUUID();
        admin.update("insert into account (id, email, name, status) values (?, ?, ?, 'ACTIVE')", account, account + "@example.test", name);
        admin.update("insert into account_link (id, account_id, organization_id, role, status) values (?, ?, ?, ?, ?)", link, account, org, role, status);
        for (UUID u : units) admin.update("insert into account_link_unit (link_id, organization_id, unit_id) values (?, ?, ?)", link, org, u);
        return account;
    }

    PlatformOrganizations.Row row(String name) {
        return list(null).items().stream().filter(r -> r.name().equals(name)).findFirst().orElseThrow();
    }

    /** Unidade ativa com a configuração de pagamento: reference preenchida = conectada; lostReason e lostAt = perdida. */
    UUID unit(UUID org, String name, String city, boolean active, String reference, String lostReason, String lostAt) {
        UUID id = UUID.randomUUID();
        raw("insert into unit (id, organization_id, name, short_name, city, active) values (?, ?, ?, ?, ?, ?)", id, org, name, id.toString().substring(0, 8), city, active);
        raw("insert into unit_settings (organization_id, unit_id) values (?, ?)", org, id);
        if (reference != null || lostReason != null) br.com.ctcore.db.AccountFixtures.set(id, reference, lostReason, lostAt);
        return id;
    }

    /** Pessoa da gestão com vínculo ativo e o último acesso dado. */
    void member(UUID org, String role, String name, String lastAccess) {
        UUID account = UUID.randomUUID();
        admin.update("insert into account (id, email, name, status) values (?, ?, ?, 'ACTIVE')", account, account + "@example.test", name);
        admin.update("insert into account_link (id, account_id, organization_id, role, status, last_access_at) values (gen_random_uuid(), ?, ?, ?, 'ACTIVE', ?::timestamptz)",
                account, org, role, lastAccess);
    }

    void clazz(UUID org, UUID unit) {
        raw("insert into training_class (id, organization_id, unit_id, name, name_key, modality_id, head_teacher_id) values (?, ?, ?, 'Turma', 'turma', ?, ?)",
                UUID.randomUUID(), org, unit, UUID.randomUUID(), UUID.randomUUID());
    }

    /** Aluno com uma matrícula de modalidade de {@code from} até {@code to} (vazio: ainda ativa). */
    void student(UUID org, UUID unit, String from, String to) {
        UUID id = UUID.randomUUID();
        raw("insert into student (id, organization_id, registered_unit_id, name, name_key, birth_date, postal_code, street, number, district, city, state) "
                + "values (?, ?, ?, 'Aluno Ficticio', 'aluno ficticio', date '2000-01-01', '00000000', 'Rua', '1', 'Centro', 'Cidade', 'SP')", id, org, unit);
        raw("insert into enrollment_modality (id, organization_id, enrollment_id, student_id, unit_id, modality_id, primary_class_id, plan_id, status, started_at, ended_at, next_period_start, next_due_on) "
                + "values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?::timestamptz, ?::timestamptz, date '2100-01-10', date '2100-01-10')", UUID.randomUUID(), org, UUID.randomUUID(), id, unit, UUID.randomUUID(), UUID.randomUUID(),
                UUID.randomUUID(), to == null ? "ACTIVE" : "ENDED", from, to);
    }

    /** Organização que opera (unidade conectada, turma, aluno) e é acessada ontem: sem nenhum motivo de risco nem configuração incompleta. */
    UUID healthy(String name) {
        UUID org = org(name, "2026-01-01T12:00:00Z");
        subscription(org, "ACTIVE", null);
        UUID unit = unit(org, "Sede", "Niterói", true, "ref", null, null);
        clazz(org, unit);
        student(org, unit, "2026-01-02T12:00:00Z", null);
        member(org, "COORDINATOR", "Coordenador de " + name, "2026-12-15T12:00:00Z");
        return org;
    }
}
