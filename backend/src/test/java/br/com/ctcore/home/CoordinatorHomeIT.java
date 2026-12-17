package br.com.ctcore.home;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.OrganizationBase;
import br.com.ctcore.organization.UnitScope;
import br.com.ctcore.student.EnrollmentFixtures;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-INI-01: GET /home/coordinator, resumo do Início do Coordenador. Hoje é 2026-10-15 (America/Sao_Paulo), relógio fixo. */
class CoordinatorHomeIT extends OrganizationBase {
    @Autowired JdbcClient jdbc;
    @Autowired OrganizationTransactions transactions;
    @Autowired UnitScope scope;
    @Autowired ObjectMapper json;

    @BeforeEach
    @AfterEach
    void clean() {
        truncateCascade(adminJdbc(), "organization", "account");
    }

    private CoordinatorHome.View read(AccountPrincipal who, UUID unitId) {
        var home = new CoordinatorHome(jdbc, transactions, scope, Clock.fixed(Instant.parse("2026-10-15T12:00:00Z"), ZoneOffset.UTC));
        try (var ignored = OrganizationContext.open(who)) {
            return home.read(who, unitId);
        }
    }

    private static MockHttpServletRequestBuilder route(UUID unitId) {
        var r = MockMvcRequestBuilders.get("/api/v1/home/coordinator");
        return unitId == null ? r : r.param("unitId", unitId.toString());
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

    private UUID enroll(Tenant t, UUID student, UUID unit, String status, int kind) {
        return EnrollmentFixtures.enroll(adminJdbc(), t.orgId(), student, unit, status, kind, null).row();
    }

    /** Cobrança avulsa com vencimento e situação gravada; o pagamento, quando há, é confirmado em {@code paidAt} (UTC). */
    private void charge(Tenant t, UUID unit, UUID student, String due, long amount, String status, String paidAt) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into charge (id, organization_id, unit_id, student_id, type, description, due_on, amount_cents, plan_cents, status) "
                + "values (?, ?, ?, ?, 'ONE_OFF', 'Kimono', ?::date, ?, ?, ?)", id, t.orgId(), unit, student, due, amount, amount, status);
        if (paidAt != null) {
            adminJdbc().update("insert into payment (id, organization_id, charge_id, student_id, unit_id, amount_cents, method, origin, paid_at) "
                    + "values (?, ?, ?, ?, ?, ?, 'PIX_MP', 'PORTAL', ?::timestamptz)", UUID.randomUUID(), t.orgId(), id, student, unit, amount, paidAt);
        }
    }

    /** Pedido de encerramento do portal na linha de modalidade, com a situação dada. */
    private void request(Tenant t, UUID unit, UUID student, UUID row, String status) {
        UUID account = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", account, "home-" + account + "@example.com");
        adminJdbc().update("insert into portal_request (id, organization_id, student_id, unit_id, kind, enrollment_modality_id, reason, status, requested_by_account_id, ip, "
                + "decided_at) values (?, ?, ?, ?, 'CLOSURE', ?, 'SCHEDULE', ?, ?, '203.0.113.1', case when ? = 'OPEN' then null else now() end)",
                UUID.randomUUID(), t.orgId(), student, unit, row, status, account, status);
    }

    private static CoordinatorHome.UnitView unit(CoordinatorHome.View v, UUID id) {
        return v.units().stream().filter(u -> u.id().equals(id)).findFirst().orElseThrow(() -> new AssertionError("unidade ausente: " + id));
    }

    @Test
    @DisplayName("RF-INI-01: CA2: alunos ativos distintos no total e por unidade; sem modalidade ativa não conta")
    void activeStudents() {
        var t = tenant();
        UUID b = addUnit(t, "Zeta");
        UUID s1 = student(t, t.unitId(), "Ana"), s2 = student(t, t.unitId(), "Bia"), s3 = student(t, t.unitId(), "Caio"), s4 = student(t, b, "Duda");
        UUID ended = student(t, t.unitId(), "Edu");
        enroll(t, s1, t.unitId(), "ACTIVE", 0);
        enroll(t, s2, t.unitId(), "ACTIVE", 0);
        enroll(t, s3, t.unitId(), "ACTIVE", 0);
        enroll(t, s3, b, "ACTIVE", 1);
        enroll(t, s4, b, "ACTIVE", 1);
        enroll(t, ended, t.unitId(), "ENDED", 2);

        var v = read(who(t, Role.COORDINATOR), null);
        assertThat(v.activeStudents()).isEqualTo(4);
        assertThat(v.units()).extracting(CoordinatorHome.UnitView::name).containsExactly("Unit", "Zeta");
        assertThat(unit(v, t.unitId()).activeStudents()).isEqualTo(3);
        assertThat(unit(v, b).activeStudents()).isEqualTo(2);
    }

    @Test
    @DisplayName("RF-INI-01: CA3: dinheiro do mês no fuso da unidade; cancelada e do mês seguinte não somam")
    void money() {
        var t = tenant();
        UUID s = student(t, t.unitId(), "Ana");
        charge(t, t.unitId(), s, "2026-10-05", 10000, "PAID", "2026-10-06T15:00:00Z");
        charge(t, t.unitId(), s, "2026-09-10", 20000, "PAID", "2026-09-20T15:00:00Z");
        // Paga às 01h de 01/10 em UTC: ainda 30/09 em São Paulo, fica fora do mês.
        charge(t, t.unitId(), s, "2026-09-30", 64000, "PAID", "2026-10-01T01:00:00Z");
        charge(t, t.unitId(), s, "2026-10-20", 40000, "OPEN", null);
        charge(t, t.unitId(), s, "2026-10-31", 2000, "OPEN", null);
        charge(t, t.unitId(), s, "2026-10-25", 1000, "IN_REVIEW", null);
        charge(t, t.unitId(), s, "2026-11-10", 80000, "OPEN", null);
        charge(t, t.unitId(), s, "2026-10-01", 16000, "OPEN", null);
        charge(t, t.unitId(), s, "2026-08-01", 4000, "OPEN", null);
        charge(t, t.unitId(), s, "2026-10-20", 32000, "CANCELED", null);

        var v = read(who(t, Role.COORDINATOR), null);
        assertThat(v.receivedCents()).isEqualTo(10000);
        assertThat(v.receivableCents()).isEqualTo(43000);
        assertThat(v.overdueCents()).isEqualTo(20000);
        assertThat(v.overdueCount()).isEqualTo(2);
        assertThat(unit(v, t.unitId()).receivedCents()).isEqualTo(10000);
        assertThat(unit(v, t.unitId()).pendingProofs()).isEqualTo(1);
    }

    @Test
    @DisplayName("RF-INI-01: CA4: comprovantes em conferência e pedidos abertos por unidade")
    void pendings() {
        var t = tenant();
        UUID b = addUnit(t, "Zeta");
        UUID s = student(t, t.unitId(), "Ana"), other = student(t, b, "Bia");
        UUID row = enroll(t, s, t.unitId(), "ACTIVE", 0), otherRow = enroll(t, other, b, "ACTIVE", 1);
        charge(t, t.unitId(), s, "2026-10-20", 1000, "IN_REVIEW", null);
        charge(t, t.unitId(), s, "2026-10-21", 1000, "IN_REVIEW", null);
        request(t, t.unitId(), s, row, "OPEN");
        request(t, t.unitId(), s, row, "APPROVED");
        request(t, b, other, otherRow, "REFUSED");

        var v = read(who(t, Role.COORDINATOR), null);
        assertThat(unit(v, t.unitId()).pendingProofs()).isEqualTo(2);
        assertThat(unit(v, t.unitId()).openRequests()).isEqualTo(1);
        assertThat(unit(v, b).pendingProofs()).isZero();
        assertThat(unit(v, b).openRequests()).isZero();
    }

    @Test
    @DisplayName("RF-INI-01: CA6: com unitId, todos os números são só da unidade; unidade de outra organização ou inexistente 404")
    void unitFilter() throws Exception {
        var t = tenant();
        var other = tenant();
        UUID b = addUnit(t, "Zeta");
        UUID s1 = student(t, t.unitId(), "Ana"), s2 = student(t, b, "Bia");
        enroll(t, s1, t.unitId(), "ACTIVE", 0);
        enroll(t, s2, b, "ACTIVE", 1);
        charge(t, t.unitId(), s1, "2026-10-01", 5000, "OPEN", null);
        charge(t, b, s2, "2026-10-02", 7000, "OPEN", null);
        charge(t, b, s2, "2026-10-05", 3000, "PAID", "2026-10-06T15:00:00Z");
        var coordinator = who(t, Role.COORDINATOR);

        var v = read(coordinator, b);
        assertThat(v.units()).extracting(CoordinatorHome.UnitView::id).containsExactly(b);
        assertThat(v.activeStudents()).isEqualTo(1);
        assertThat(v.overdueCents()).isEqualTo(7000);
        assertThat(v.overdueCount()).isEqualTo(1);
        assertThat(v.receivedCents()).isEqualTo(3000);

        var response = call(route(b), coordinator).getResponse();
        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(200);
        assertThat(json.readTree(response.getContentAsString()).path("units").findValuesAsText("id")).containsExactly(b.toString());
        assertThat(call(route(other.unitId()), coordinator).getResponse().getStatus()).isEqualTo(404);
        assertThat(call(route(UUID.randomUUID()), coordinator).getResponse().getStatus()).isEqualTo(404);
    }

    @Test
    @DisplayName("RF-INI-01: CA8: nada da outra organização entra nos números, nem pela rota nem direto sob a sessão (RLS)")
    void isolation() throws Exception {
        var a = tenant();
        var b = tenant();
        UUID sa = student(a, a.unitId(), "Ana"), sb = student(b, b.unitId(), "Bia");
        enroll(a, sa, a.unitId(), "ACTIVE", 0);
        UUID rowB = enroll(b, sb, b.unitId(), "ACTIVE", 0);
        charge(a, a.unitId(), sa, "2026-10-01", 1000, "OPEN", null);
        charge(b, b.unitId(), sb, "2026-10-01", 99000, "OPEN", null);
        charge(b, b.unitId(), sb, "2026-10-20", 99000, "IN_REVIEW", null);
        request(b, b.unitId(), sb, rowB, "OPEN");

        var v = read(who(a, Role.COORDINATOR), null);
        assertThat(v.units()).extracting(CoordinatorHome.UnitView::id).containsExactly(a.unitId());
        assertThat(v.activeStudents()).isEqualTo(1);
        assertThat(v.overdueCents()).isEqualTo(1000);
        assertThat(unit(v, a.unitId()).pendingProofs()).isZero();
        assertThat(unit(v, a.unitId()).openRequests()).isZero();

        var response = call(route(null), who(a, Role.COORDINATOR)).getResponse();
        assertThat(response.getStatus()).isEqualTo(200);
        JsonNode body = json.readTree(response.getContentAsString());
        assertThat(body.fieldNames()).toIterable().containsExactlyInAnyOrder("activeStudents", "receivedCents", "receivableCents", "overdueCents", "overdueCount", "units", "deletionRequests");
        assertThat(body.path("units").get(0).fieldNames()).toIterable()
                .containsExactlyInAnyOrder("id", "name", "activeStudents", "receivedCents", "pendingProofs", "openRequests");
        assertThat(body.toString()).doesNotContain(b.unitId().toString());

        try (Connection app = DriverManager.getConnection(POSTGRES.getJdbcUrl(), "ctcore_app", "synthetic_runtime"); Statement sql = app.createStatement()) {
            app.setAutoCommit(false);
            sql.execute("select set_config('app.organization_id', '" + a.orgId() + "', true)");
            for (String table : new String[] {"unit", "enrollment_modality", "charge", "payment", "portal_request"}) {
                try (var rows = sql.executeQuery("select count(*) from " + table + " where organization_id = '" + b.orgId() + "'")) {
                    assertThat(rows.next()).isTrue();
                    assertThat(rows.getInt(1)).as(table).isZero();
                }
            }
            app.rollback();
        }
    }

    @Test
    @DisplayName("RF-INI-01: CA8: Administrador, Professor e portal 403; sem sessão 401; só leitura, sem auditoria")
    void profiles() throws Exception {
        var t = tenant();
        for (Role role : new Role[] {Role.ADMINISTRATOR, Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            assertThat(call(route(null), who(t, role)).getResponse().getStatus()).as(role.name()).isEqualTo(403);
            assertThat(call(route(t.unitId()), who(t, role)).getResponse().getStatus()).as(role.name()).isEqualTo(403);
        }
        assertThat(raw(route(null), null).getResponse().getStatus()).isEqualTo(401);
        assertThat(call(route(null), who(t, Role.COORDINATOR)).getResponse().getStatus()).isEqualTo(200);
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ?", Integer.class, t.orgId())).isZero();
    }

    private UUID account(String email) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", id, id + "-" + email);
        return id;
    }

    /** Pedido de exclusão da conta; {@code due} em dias a partir de 2026-10-15. */
    private UUID deletion(Tenant t, UUID account, String status, int dueInDays) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into account_deletion_request (id, organization_id, account_id, status, requested_at, due_at, done_at) "
                + "values (?, ?, ?, ?, '2026-10-01T12:00:00Z'::timestamptz, '2026-10-15T12:00:00Z'::timestamptz + (? * interval '1 day'), case when ? = 'DONE' then now() end)",
                id, t.orgId(), account, status, dueInDays, status);
        return id;
    }

    private void guardianOf(Tenant t, UUID account, UUID... students) {
        UUID g = UUID.randomUUID();
        adminJdbc().update("insert into guardian (id, organization_id, account_id, name, cpf, phone) values (?, ?, ?, 'Responsável', ?, '11987654321')", g, t.orgId(), account,
                String.valueOf(10000000000L + Math.abs(g.hashCode()) % 1000000000L));
        for (UUID s : students) adminJdbc().update("insert into student_guardian (organization_id, student_id, guardian_id, financial) values (?, ?, ?, true)", t.orgId(), s, g);
    }

    @Test
    @DisplayName("RF-LGP-03: CA1-CA3: abertos por prazo, concluído fora, filhos em ordem de nome, independe da unidade")
    void deletionRequests() {
        var t = tenant();
        UUID adult = student(t, t.unitId(), "Ana");
        UUID accAdult = account("ana@example.com");
        adminJdbc().update("update student set account_id = ? where id = ?", accAdult, adult);
        UUID k1 = student(t, t.unitId(), "Zeca"), k2 = student(t, t.unitId(), "Bia");
        UUID accGuardian = account("resp@example.com");
        guardianOf(t, accGuardian, k1, k2);
        UUID late = deletion(t, accGuardian, "OPEN", 9), soon = deletion(t, accAdult, "OPEN", -3);
        deletion(t, account("done@example.com"), "DONE", 1);

        for (UUID unit : new UUID[] {null, t.unitId()}) {
            var list = read(who(t, Role.COORDINATOR), unit).deletionRequests();
            assertThat(list).extracting(CoordinatorHome.DeletionRequest::id).containsExactly(soon, late);
            assertThat(list.get(0).requestedAt()).isEqualTo(Instant.parse("2026-10-01T12:00:00Z"));
            assertThat(list.get(0).dueAt()).isEqualTo(Instant.parse("2026-10-12T12:00:00Z"));
            assertThat(list.get(0).students()).extracting(CoordinatorHome.StudentRef::id).containsExactly(adult);
            assertThat(list.get(1).students()).extracting(CoordinatorHome.StudentRef::name).containsExactly("Bia", "Zeca");
        }
    }

    @Test
    @DisplayName("RF-LGP-03: CA2/CA4/CA5: sem pedido é lista vazia; pedido de outra organização não aparece; resposta sem dado pessoal")
    void deletionRequestsIsolationAndShape() throws Exception {
        var a = tenant();
        var b = tenant();
        assertThat(read(who(a, Role.COORDINATOR), null).deletionRequests()).isEmpty();
        UUID acc = account("b@example.com");
        adminJdbc().update("update student set account_id = ? where id = ?", acc, student(b, b.unitId(), "Bia"));
        deletion(b, acc, "OPEN", 5);
        assertThat(read(who(a, Role.COORDINATOR), null).deletionRequests()).isEmpty();
        assertThat(read(who(b, Role.COORDINATOR), null).deletionRequests()).hasSize(1);

        JsonNode item = json.readTree(call(route(null), who(b, Role.COORDINATOR)).getResponse().getContentAsString()).path("deletionRequests").get(0);
        assertThat(item.fieldNames()).toIterable().containsExactlyInAnyOrder("id", "requestedAt", "dueAt", "students");
        assertThat(item.path("students").get(0).fieldNames()).toIterable().containsExactlyInAnyOrder("id", "name");
        assertThat(item.toString()).doesNotContain(acc.toString());
    }
}
