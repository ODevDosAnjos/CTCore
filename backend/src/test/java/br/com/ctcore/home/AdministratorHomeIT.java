package br.com.ctcore.home;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.modality.Modalities;
import br.com.ctcore.organization.OrganizationBase;
import br.com.ctcore.organization.UnitScope;
import br.com.ctcore.payment.ReceivedMoney;
import br.com.ctcore.student.Students;
import br.com.ctcore.agenda.Agenda;
import br.com.ctcore.student.EnrollmentFixtures;
import br.com.ctcore.trainingclass.TrainingClasses;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/**
 * RF-INI-02: GET /home/administrator, resumo do Início do Administrador. O relógio fixo é 2026-10-16T01:30Z: na JVM (UTC) já é dia 16, na
 * unidade (America/Sao_Paulo) ainda é 15/10 às 22h30; o dia da unidade é o que vale.
 */
class AdministratorHomeIT extends OrganizationBase {
    private static final Clock CLOCK = Clock.fixed(Instant.parse("2026-10-16T01:30:00Z"), ZoneOffset.UTC);

    @Autowired JdbcClient jdbc;
    @Autowired OrganizationTransactions transactions;
    @Autowired UnitScope scope;
    @Autowired TrainingClasses classes;
    @Autowired ObjectMapper json;
    @Autowired Students students;
    @Autowired ReceivedMoney money;

    @BeforeEach
    @AfterEach
    void clean() {
        truncateCascade(adminJdbc(), "organization", "account");
    }

    private AdministratorHome.View read(AccountPrincipal who, UUID unitId) {
        var aggregates = new CoordinatorHome(jdbc, transactions, scope, students, classes, money, CLOCK);
        var home = new AdministratorHome(jdbc, transactions, scope, classes, aggregates, money, CLOCK);
        try (var ignored = OrganizationContext.open(who)) {
            return home.read(who, unitId);
        }
    }

    private static MockHttpServletRequestBuilder route(UUID unitId) {
        var r = MockMvcRequestBuilders.get("/api/v1/home/administrator");
        return unitId == null ? r : r.param("unitId", unitId.toString());
    }

    /** Administrador com vínculo só nas unidades dadas. */
    private AccountPrincipal admin(Tenant t, UUID... units) {
        return new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.ADMINISTRATOR, Set.of(units));
    }

    private UUID addUnit(Tenant t, String name) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name) values (?, ?, ?, ?)", id, t.orgId(), name, "u" + id.toString().substring(0, 12));
        adminJdbc().update("insert into unit_settings (organization_id, unit_id) values (?, ?)", t.orgId(), id);
        return id;
    }

    private UUID student(Tenant t, UUID unit, String name) {
        return BillingFixtures.student(adminJdbc(), t.orgId(), unit, name, "1990-01-01");
    }

    private void enroll(Tenant t, UUID student, UUID unit, String status, int kind) {
        EnrollmentFixtures.enroll(adminJdbc(), t.orgId(), student, unit, status, kind, null);
    }

    private void charge(Tenant t, UUID unit, UUID student, String due, long amount, String status, String paidAt) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into charge (id, organization_id, unit_id, student_id, type, description, due_on, amount_cents, plan_cents, status) "
                + "values (?, ?, ?, ?, 'ONE_OFF', 'Kimono', ?::date, ?, ?, ?)", id, t.orgId(), unit, student, due, amount, amount, status);
        if (paidAt != null) {
            adminJdbc().update("insert into payment (id, organization_id, charge_id, student_id, unit_id, amount_cents, method, origin, paid_at) "
                    + "values (?, ?, ?, ?, ?, ?, 'PIX_MP', 'PORTAL', ?::timestamptz)", UUID.randomUUID(), t.orgId(), id, student, unit, amount, paidAt);
        }
    }

    private UUID payment(Tenant t, long amount) {
        return adminJdbc().queryForObject("select id from payment where organization_id = ? and amount_cents = ?", UUID.class, t.orgId(), amount);
    }

    private UUID modality(Tenant t, UUID unit) {
        UUID id = adminJdbc().queryForObject("select id from modality order by name limit 1", UUID.class);
        adminJdbc().update("insert into organization_modality (organization_id, modality_id, active) values (?, ?, true) on conflict do nothing", t.orgId(), id);
        adminJdbc().update("insert into unit_modality (organization_id, unit_id, modality_id, offered) values (?, ?, ?, true) on conflict do nothing", t.orgId(), unit, id);
        return id;
    }

    private UUID teacher(Tenant t, UUID unit, String name) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into teacher (id, organization_id, name, name_key) values (?, ?, ?, ?)", id, t.orgId(), name, Modalities.normalize(name));
        adminJdbc().update("insert into teacher_unit (organization_id, teacher_id, unit_id) values (?, ?, ?)", t.orgId(), id, unit);
        return id;
    }

    private UUID klass(Tenant t, UUID unit, String name, UUID modality, UUID head) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into training_class (id, organization_id, unit_id, name, name_key, modality_id, head_teacher_id, status) "
                + "values (?, ?, ?, ?, ?, ?, ?, 'ACTIVE')", id, t.orgId(), unit, name, Modalities.normalize(name), modality, head);
        adminJdbc().update("insert into teacher_modality (organization_id, teacher_id, modality_id, level_id, degree) values (?, ?, ?, null, 0) on conflict do nothing",
                t.orgId(), head, modality);
        return id;
    }

    private void lesson(Tenant t, UUID unit, UUID klass, UUID teacher, String date, String from, boolean cancelled) {
        adminJdbc().update("insert into lesson (id, organization_id, unit_id, class_id, lesson_date, starts_at, ends_at, teacher_id, cancelled, cancel_reason) "
                + "values (?, ?, ?, ?, ?::date, ?::time, ?::time, ?, ?, ?)", UUID.randomUUID(), t.orgId(), unit, klass, date, from,
                java.time.LocalTime.parse(from).plusHours(1).toString(), teacher, cancelled, cancelled ? "Motivo" : null);
    }

    private void adhoc(Tenant t, UUID unit, UUID modality, UUID teacher, String date, String from, String title) {
        adminJdbc().update("insert into lesson (id, organization_id, unit_id, lesson_date, starts_at, ends_at, teacher_id, title, modality_id) "
                + "values (?, ?, ?, ?::date, ?::time, ?::time, ?, ?, ?)", UUID.randomUUID(), t.orgId(), unit, date, from,
                java.time.LocalTime.parse(from).plusHours(1).toString(), teacher, title, modality);
    }

    /** Cobrança com tipo, vencimento e situação; devolve o id. */
    private UUID chargeOfType(Tenant t, UUID unit, UUID student, String type, String due, long amount, String status) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into charge (id, organization_id, unit_id, student_id, type, description, due_on, amount_cents, plan_cents, status) "
                + "values (?, ?, ?, ?, ?, 'Item', ?::date, ?, ?, ?)", id, t.orgId(), unit, student, type, due, amount, amount, status);
        return id;
    }

    private static AdministratorHome.UnitPendings unit(AdministratorHome.View v, UUID id) {
        return v.units().stream().filter(u -> u.id().equals(id)).findFirst().orElseThrow();
    }

    @Test
    @DisplayName("RF-INI-02 (924): CA1: recebido hoje no fuso da unidade; o devolvido hoje desconta; ontem e unidade fora do vínculo ficam fora")
    void receivedToday() {
        var t = tenant();
        UUID out = addUnit(t, "Fora");
        UUID s = student(t, t.unitId(), "Ana"), other = student(t, out, "Edu");
        charge(t, t.unitId(), s, "2026-10-05", 100, "PAID", "2026-10-15T15:00:00Z");
        charge(t, t.unitId(), s, "2026-10-05", 200, "PAID", "2026-10-16T01:00:00Z");
        charge(t, t.unitId(), s, "2026-10-05", 400, "PAID", "2026-10-15T02:00:00Z");
        charge(t, t.unitId(), s, "2026-10-05", 800, "REFUNDED", "2026-10-15T15:00:00Z");
        BillingFixtures.refund(adminJdbc(), payment(t, 800), 800, "TOTAL", "2026-10-15T16:00:00Z");
        charge(t, out, other, "2026-10-05", 1600, "PAID", "2026-10-15T15:00:00Z");

        var v = read(admin(t, t.unitId()), null);
        assertThat(v.receivedTodayCents()).isEqualTo(300);
        assertThat(v.refundedTodayCents()).isEqualTo(800);
        assertThat(v.receivedTodayCount()).isEqualTo(3);
    }

    @Test
    @DisplayName("RF-INI-02 (924): CA2: vencem hoje são as mensalidades em aberto de 15/10, como na lista filtrada")
    void dueToday() throws Exception {
        var t = tenant();
        UUID out = addUnit(t, "Fora");
        UUID s = student(t, t.unitId(), "Ana"), other = student(t, out, "Edu");
        chargeOfType(t, t.unitId(), s, "MONTHLY", "2026-10-15", 100, "OPEN");
        chargeOfType(t, t.unitId(), s, "ONE_OFF", "2026-10-15", 200, "OPEN");
        chargeOfType(t, t.unitId(), s, "MONTHLY", "2026-10-15", 400, "PAID");
        chargeOfType(t, t.unitId(), s, "MONTHLY", "2026-10-15", 800, "CANCELED");
        chargeOfType(t, t.unitId(), s, "MONTHLY", "2026-10-16", 1600, "OPEN");
        chargeOfType(t, out, other, "MONTHLY", "2026-10-15", 3200, "OPEN");

        var admin = admin(t, t.unitId());
        var v = read(admin, null);
        assertThat(v.dueTodayCents()).isEqualTo(100);
        assertThat(v.dueTodayCount()).isEqualTo(1);
    }

    @Test
    @DisplayName("RF-INI-02 (924): CA3: o que pede ação por unidade do vínculo; o aluno de duas unidades conta uma vez no selo")
    void pendings() {
        var t = tenant();
        UUID b = addUnit(t, "Zeta"), out = addUnit(t, "Fora");
        adminJdbc().update("update organization_settings set deactivation_days = 30 where organization_id = ?", t.orgId());
        UUID s = student(t, t.unitId(), "Ana"), other = student(t, out, "Edu");
        enroll(t, s, t.unitId(), "ENDED", 0);
        enroll(t, s, b, "ACTIVE", 1);
        enroll(t, other, out, "ACTIVE", 0);
        chargeOfType(t, t.unitId(), s, "MONTHLY", "2026-09-15", 100, "OPEN");
        chargeOfType(t, out, other, "MONTHLY", "2026-09-15", 100, "OPEN");

        var v = read(admin(t, t.unitId(), b), null);
        assertThat(v.units()).extracting(AdministratorHome.UnitPendings::name).containsExactly("Unit", "Zeta");
        assertThat(unit(v, t.unitId()).overdueCount()).isEqualTo(1);
        assertThat(unit(v, b).overdueCount()).isZero();
        assertThat(unit(v, t.unitId()).incompleteCount()).isEqualTo(1);
        assertThat(unit(v, b).incompleteCount()).isEqualTo(1);
        assertThat(v.incompleteCount()).isEqualTo(1);
        assertThat(unit(v, t.unitId()).pendingProofs()).isZero();
        assertThat(unit(v, t.unitId()).openRequests()).isZero();
        assertThat(v.emailProblemCount()).isZero();
    }

    @Test
    @DisplayName("Issue 1292: \"cadastro incompleto\" não conta quem só não tem endereço, só quem tem CPF ou e-mail faltando")
    void missingAddressIsNotIncomplete() {
        var t = tenant();
        UUID ana = student(t, t.unitId(), "Ana"), bia = student(t, t.unitId(), "Bia");
        adminJdbc().update("update student set cpf = '52998224725', email = 'bia@ficticia.example', postal_code = null, street = null, number = null, district = null, "
                + "city = null, state = null where id = ?", bia);
        enroll(t, ana, t.unitId(), "ACTIVE", 0);
        enroll(t, bia, t.unitId(), "ACTIVE", 1);

        var v = read(admin(t, t.unitId()), null);
        assertThat(v.incompleteCount()).isEqualTo(1);
        assertThat(unit(v, t.unitId()).incompleteCount()).isEqualTo(1);
    }

    @Test
    @DisplayName("RF-INI-02 (924): CA5: situação de cada aula na hora da unidade (22h30)")
    void lessonStatus() {
        var t = tenant();
        UUID mod = modality(t, t.unitId());
        UUID prof = teacher(t, t.unitId(), "Prof Ana");
        adhoc(t, t.unitId(), mod, prof, "2026-10-15", "12:00", "Meio-dia");
        adhoc(t, t.unitId(), mod, prof, "2026-10-15", "22:00", "Agora");
        adhoc(t, t.unitId(), mod, prof, "2026-10-15", "22:45", "Depois");
        adhoc(t, t.unitId(), mod, prof, "2026-10-15", "08:00", "Sem aula");
        adminJdbc().update("update lesson set cancelled = true, cancel_reason = 'Motivo' where title = 'Sem aula'");

        assertThat(read(admin(t, t.unitId()), null).lessonsToday()).extracting(AdministratorHome.Lesson::status)
                .containsExactly(Agenda.Status.CANCELLED, Agenda.Status.COMPLETED, Agenda.Status.IN_PROGRESS, Agenda.Status.SCHEDULED);
    }

    @Test
    @DisplayName("RF-INI-02: CA4: aulas de hoje no dia da unidade (a JVM já está em 16/10), em ordem de horário, com cancelada e avulsa")
    void lessonsToday() {
        var t = tenant();
        UUID mod = modality(t, t.unitId());
        UUID prof = teacher(t, t.unitId(), "Prof Ana");
        UUID withGroup = klass(t, t.unitId(), "Turma Noite", mod, prof);
        UUID noGroup = klass(t, t.unitId(), "Turma Manha", mod, prof);
        UUID student = student(t, t.unitId(), "Aluno");
        adminJdbc().update("update enrollment_modality set primary_class_id = ? where id = ?", withGroup,
                EnrollmentFixtures.enroll(adminJdbc(), t.orgId(), student, t.unitId(), "ACTIVE", 0, null).row());
        lesson(t, t.unitId(), withGroup, prof, "2026-10-15", "19:00", false);
        lesson(t, t.unitId(), noGroup, prof, "2026-10-15", "08:00", true);
        adhoc(t, t.unitId(), mod, prof, "2026-10-15", "12:00", "Seminário");
        lesson(t, t.unitId(), withGroup, prof, "2026-10-14", "19:00", false);
        lesson(t, t.unitId(), withGroup, prof, "2026-10-16", "19:00", false);

        var v = read(admin(t, t.unitId()), null);
        assertThat(v.lessonsToday()).hasSize(3).extracting(AdministratorHome.Lesson::startsAt).containsExactly("08:00", "12:00", "19:00");
        var first = v.lessonsToday().get(0);
        assertThat(first.cancelled()).isTrue();
        assertThat(first.trainingClass().name()).isEqualTo("Turma Manha");
        var second = v.lessonsToday().get(1);
        assertThat(second.trainingClass()).isNull();
        assertThat(second.title()).isEqualTo("Seminário");
        assertThat(second.activeStudents()).isZero();
        var third = v.lessonsToday().get(2);
        assertThat(third.date()).isEqualTo("2026-10-15");
        assertThat(third.activeStudents()).isEqualTo(1);
        assertThat(third.unit().name()).isEqualTo("Unit");
        assertThat(third.teacher().name()).isEqualTo("Prof Ana");
        assertThat(third.modality().id()).isEqualTo(mod);
    }

    @Test
    @DisplayName("RF-INI-02: CA8, CA10: com unitId só a unidade; fora do alcance, de outra organização ou inexistente 404")
    void unitFilter() throws Exception {
        var t = tenant();
        var other = tenant();
        UUID b = addUnit(t, "Zeta"), c = addUnit(t, "Fora");
        UUID s1 = student(t, t.unitId(), "Ana"), s2 = student(t, b, "Bia");
        enroll(t, s1, t.unitId(), "ACTIVE", 0);
        enroll(t, s2, b, "ACTIVE", 1);
        charge(t, t.unitId(), s1, "2026-10-01", 5000, "OPEN", null);
        charge(t, b, s2, "2026-10-02", 7000, "OPEN", null);
        var admin = admin(t, t.unitId(), b);

        var v = read(admin, b);
        assertThat(v.units()).extracting(AdministratorHome.UnitPendings::id).containsExactly(b);
        assertThat(unit(v, b).overdueCount()).isEqualTo(1);

        var response = call(route(b), admin).getResponse();
        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(200);
        assertThat(call(route(c), admin).getResponse().getStatus()).isEqualTo(404);
        assertThat(call(route(other.unitId()), admin).getResponse().getStatus()).isEqualTo(404);
        assertThat(call(route(UUID.randomUUID()), admin).getResponse().getStatus()).isEqualTo(404);
    }

    @Test
    @DisplayName("RF-INI-02: CA10: nada da outra organização entra, nem pela rota nem direto sob a sessão (RLS)")
    void isolation() throws Exception {
        var a = tenant();
        var b = tenant();
        UUID sa = student(a, a.unitId(), "Ana"), sb = student(b, b.unitId(), "Bia");
        enroll(a, sa, a.unitId(), "ACTIVE", 0);
        enroll(b, sb, b.unitId(), "ACTIVE", 0);
        charge(a, a.unitId(), sa, "2026-10-01", 1000, "OPEN", null);
        charge(b, b.unitId(), sb, "2026-10-01", 99000, "OPEN", null);
        charge(b, b.unitId(), sb, "2026-10-05", 7000, "PAID", "2026-10-15T15:00:00Z");
        BillingFixtures.refund(adminJdbc(), payment(b, 7000), 3000, "PARTIAL", "2026-10-15T16:00:00Z");
        UUID modB = modality(b, b.unitId());
        UUID profB = teacher(b, b.unitId(), "Prof Bia");
        adhoc(b, b.unitId(), modB, profB, "2026-10-15", "10:00", "Alheia");

        var v = read(admin(a, a.unitId()), null);
        assertThat(v.units()).extracting(AdministratorHome.UnitPendings::id).containsExactly(a.unitId());
        assertThat(unit(v, a.unitId()).overdueCount()).isEqualTo(1);
        assertThat(v.receivedTodayCents()).isZero();
        assertThat(v.refundedTodayCents()).isZero();
        assertThat(v.lessonsToday()).isEmpty();

        var response = call(route(null), admin(a, a.unitId())).getResponse();
        assertThat(response.getStatus()).isEqualTo(200);
        JsonNode body = json.readTree(response.getContentAsString());
        assertThat(body.fieldNames()).toIterable().containsExactlyInAnyOrder("receivedTodayCents", "refundedTodayCents", "receivedTodayCount", "dueTodayCents", "dueTodayCount",
                "termPendingCount", "incompleteCount", "emailProblemCount", "units", "lessonsToday");
        assertThat(body.toString()).doesNotContain(b.unitId().toString());

        try (Connection app = DriverManager.getConnection(POSTGRES.getJdbcUrl(), "ctcore_app", "synthetic_runtime"); Statement sql = app.createStatement()) {
            app.setAutoCommit(false);
            sql.execute("select set_config('app.organization_id', '" + a.orgId() + "', true)");
            for (String table : new String[] {"unit", "enrollment_modality", "charge", "payment", "payment_refund", "lesson", "training_class", "teacher"}) {
                try (var rows = sql.executeQuery("select count(*) from " + table + " where organization_id = '" + b.orgId() + "'")) {
                    assertThat(rows.next()).isTrue();
                    assertThat(rows.getInt(1)).as(table).isZero();
                }
            }
            app.rollback();
        }
    }

    @Test
    @DisplayName("RF-INI-02: CA10: Coordenador, Professor e portal 403; sem sessão 401; só leitura, sem auditoria")
    void profiles() throws Exception {
        var t = tenant();
        for (Role role : new Role[] {Role.COORDINATOR, Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            assertThat(call(route(null), who(t, role)).getResponse().getStatus()).as(role.name()).isEqualTo(403);
            assertThat(call(route(t.unitId()), who(t, role)).getResponse().getStatus()).as(role.name()).isEqualTo(403);
        }
        assertThat(raw(route(null), null).getResponse().getStatus()).isEqualTo(401);
        assertThat(call(route(null), who(t, Role.ADMINISTRATOR)).getResponse().getStatus()).isEqualTo(200);
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ?", Integer.class, t.orgId())).isZero();
    }
}
