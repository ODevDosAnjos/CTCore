package br.com.ctcore.home;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.db.AccountFixtures;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.modality.Modalities;
import br.com.ctcore.organization.OrganizationBase;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-CAD-05: GET /home/getting-started, os "Primeiros passos" calculados dos dados. */
class GettingStartedIT extends OrganizationBase {
    private static final List<GettingStarted.Id> ALL = List.of(GettingStarted.Id.values());

    @Autowired GettingStarted gettingStarted;

    private List<GettingStarted.Step> read(AccountPrincipal who, UUID unitId) {
        try (var ignored = OrganizationContext.open(who)) {
            return gettingStarted.read(who, unitId).steps();
        }
    }

    private static List<GettingStarted.Id> done(List<GettingStarted.Step> steps) {
        return steps.stream().filter(GettingStarted.Step::done).map(GettingStarted.Step::id).toList();
    }

    private static GettingStarted.Step step(List<GettingStarted.Step> steps, GettingStarted.Id id) {
        return steps.stream().filter(s -> s.id() == id).findFirst().orElseThrow();
    }

    private static MockHttpServletRequestBuilder route(UUID unitId) {
        var r = MockMvcRequestBuilders.get("/api/v1/home/getting-started");
        return unitId == null ? r : r.param("unitId", unitId.toString());
    }

    private AccountPrincipal admin(Tenant t, UUID... units) {
        return new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.ADMINISTRATOR, Set.of(units));
    }

    private UUID addUnit(Tenant t, String name, boolean active) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name, active) values (?, ?, ?, ?, ?)", id, t.orgId(), name,
                "u" + id.toString().substring(0, 12), active);
        adminJdbc().update("insert into unit_settings (organization_id, unit_id) values (?, ?)", t.orgId(), id);
        return id;
    }

    private UUID modality() {
        return adminJdbc().queryForObject("select id from modality order by name limit 1", UUID.class);
    }

    private void unitData(UUID unit) {
        adminJdbc().update("update unit set address = 'Rua Um, 1', phone = '21900000000' where id = ?", unit);
    }

    private void plan(Tenant t, UUID unit, String status) {
        adminJdbc().update("insert into plan (id, organization_id, unit_id, modality_id, name, name_key, value_cents, status) "
                + "values (?, ?, ?, ?, 'Plano', 'plano', 100, ?)", UUID.randomUUID(), t.orgId(), unit, modality(), status);
    }

    private UUID teacher(Tenant t, UUID unit, String status) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into teacher (id, organization_id, name, name_key, status) values (?, ?, 'Prof', ?, ?)", id, t.orgId(),
                Modalities.normalize("Prof"), status);
        adminJdbc().update("insert into teacher_unit (organization_id, teacher_id, unit_id) values (?, ?, ?)", t.orgId(), id, unit);
        return id;
    }

    private void klass(Tenant t, UUID unit, String status) {
        UUID head = teacher(t, unit, "INACTIVE");
        adminJdbc().update("insert into teacher_modality (organization_id, teacher_id, modality_id, level_id, degree) values (?, ?, ?, null, 0)", t.orgId(), head, modality());
        adminJdbc().update("insert into training_class (id, organization_id, unit_id, name, name_key, modality_id, head_teacher_id, status) "
                + "values (?, ?, ?, 'Turma', 'turma', ?, ?, ?)", UUID.randomUUID(), t.orgId(), unit, modality(), head, status);
    }

    private void administrator(Tenant t, UUID unit, String status) {
        UUID account = UUID.randomUUID(), link = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Adm', 'ACTIVE')", account, account + "@example.test");
        adminJdbc().update("insert into account_link (id, account_id, organization_id, role, status) values (?, ?, ?, 'ADMINISTRATOR', ?)", link, account, t.orgId(), status);
        adminJdbc().update("insert into account_link_unit (link_id, organization_id, unit_id) values (?, ?, ?)", link, t.orgId(), unit);
    }

    private void pixKey(UUID unit) {
        adminJdbc().update("update unit_settings set pix_key = 'chave@academia.example' where unit_id = ?", unit);
    }

    private void everything(Tenant t, UUID unit) {
        unitData(unit);
        plan(t, unit, "ACTIVE");
        teacher(t, unit, "ACTIVE");
        klass(t, unit, "ACTIVE");
        BillingFixtures.student(adminJdbc(), t.orgId(), unit, "Ana", "1990-01-01");
        pixKey(unit);
    }

    @Test
    @DisplayName("RF-CAD-05: CA1: organização nova tem os dez passos pendentes, em ordem, com a unidade nos passos de unidade")
    void fresh() {
        var t = tenant();
        var steps = read(who(t, Role.COORDINATOR), null);
        assertThat(steps).extracting(GettingStarted.Step::id).containsExactlyElementsOf(ALL);
        assertThat(done(steps)).isEmpty();
        for (var s : steps) {
            boolean organization = s.id() == GettingStarted.Id.LOGO || s.id() == GettingStarted.Id.MODALITIES;
            assertThat(s.unitId()).as(s.id().name()).isEqualTo(organization ? null : t.unitId());
        }
    }

    @Test
    @DisplayName("RF-CAD-05: CA2: cada dado marca o passo; inativo não conta; sem pagamento online e convite pendente contam")
    void progress() {
        var t = tenant();
        var coordinator = who(t, Role.COORDINATOR);
        plan(t, t.unitId(), "INACTIVE");
        teacher(t, t.unitId(), "INACTIVE");
        klass(t, t.unitId(), "INACTIVE");
        AccountFixtures.set(t.unitId(), null, "DISCONNECTED", "2026-12-01T00:00:00Z");
        assertThat(done(read(coordinator, null))).isEmpty();
        AccountFixtures.set(t.unitId(), null, "TOKEN_EXPIRED", "2026-12-01T00:00:00Z");
        assertThat(done(read(coordinator, null))).isEmpty();

        adminJdbc().update("update organization set logo_url = 'logo-x.png' where id = ?", t.orgId());
        adminJdbc().update("insert into organization_modality (organization_id, modality_id, active) values (?, ?, true)", t.orgId(), modality());
        everything(t, t.unitId());
        administrator(t, t.unitId(), "PENDING");
        adminJdbc().update("update unit_settings set payment_online_disabled = true, payment_account_id = null where unit_id = ?", t.unitId());

        var steps = read(coordinator, null);
        assertThat(done(steps)).containsExactlyElementsOf(ALL);
        assertThat(steps).extracting(GettingStarted.Step::unitId).containsOnlyNulls();
    }

    @Test
    @DisplayName("RF-CAD-05: CA3: com duas unidades o passo de todas fica pendente com a outra; o filtro olha só a escolhida; desativada é ignorada")
    void units() {
        var t = tenant();
        UUID b = addUnit(t, "Zeta", true);
        addUnit(t, "Antiga", false);
        var coordinator = who(t, Role.COORDINATOR);
        pixKey(t.unitId());
        unitData(t.unitId());
        administrator(t, t.unitId(), "ACTIVE");

        var all = read(coordinator, null);
        assertThat(List.of(step(all, GettingStarted.Id.PIX_KEY), step(all, GettingStarted.Id.UNIT_DATA), step(all, GettingStarted.Id.ADMINISTRATORS)))
                .extracting(GettingStarted.Step::done, GettingStarted.Step::unitId).containsOnly(tuple(false, b));
        assertThat(done(read(coordinator, t.unitId()))).contains(GettingStarted.Id.PIX_KEY, GettingStarted.Id.UNIT_DATA, GettingStarted.Id.ADMINISTRATORS);

        pixKey(b);
        unitData(b);
        administrator(t, b, "ACTIVE");
        assertThat(done(read(coordinator, null))).containsExactly(GettingStarted.Id.UNIT_DATA, GettingStarted.Id.PIX_KEY, GettingStarted.Id.ADMINISTRATORS);
    }

    @Test
    @DisplayName("RF-CAD-05: CA4: o Administrador recebe seis passos, só das unidades dele; outra unidade e outra organização não marcam")
    void administratorView() {
        var t = tenant();
        var other = tenant();
        UUID out = addUnit(t, "Fora", true);
        everything(t, out);
        everything(other, other.unitId());

        var steps = read(admin(t, t.unitId()), null);
        assertThat(steps).extracting(GettingStarted.Step::id).containsExactly(GettingStarted.Id.UNIT_DATA, GettingStarted.Id.PLANS,
                GettingStarted.Id.TEACHERS, GettingStarted.Id.CLASSES, GettingStarted.Id.STUDENTS, GettingStarted.Id.PIX_KEY);
        assertThat(done(steps)).isEmpty();
        assertThat(done(read(admin(t, out), null))).hasSize(6);
    }

    @Test
    @DisplayName("RF-CAD-05: CA5: Professor e portal 403; sem sessão 401; unidade fora do alcance 404; sem auditoria")
    void access() throws Exception {
        var t = tenant();
        var other = tenant();
        UUID out = addUnit(t, "Fora", true), closed = addUnit(t, "Antiga", false);
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            assertThat(call(route(null), who(t, role)).getResponse().getStatus()).as(role.name()).isEqualTo(403);
        }
        assertThat(raw(route(null), null).getResponse().getStatus()).isEqualTo(401);
        var ok = call(route(t.unitId()), who(t, Role.ADMINISTRATOR)).getResponse();
        assertThat(ok.getStatus()).as(ok.getContentAsString()).isEqualTo(200);
        assertThat(ok.getContentAsString()).contains("\"UNIT_DATA\"");
        for (UUID unit : new UUID[] {out, closed, other.unitId(), UUID.randomUUID()}) {
            assertThat(call(route(unit), who(t, Role.ADMINISTRATOR)).getResponse().getStatus()).isEqualTo(404);
        }
        assertThat(call(route(closed), who(t, Role.COORDINATOR)).getResponse().getStatus()).isEqualTo(404);
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ?", Integer.class, t.orgId())).isZero();
    }
}
