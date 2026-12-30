package br.com.ctcore.home;

import static org.assertj.core.api.Assertions.assertThat;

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

    private List<GettingStarted.Step> read(AccountPrincipal who) {
        try (var ignored = OrganizationContext.open(who)) {
            return gettingStarted.read(who).steps();
        }
    }

    private static List<GettingStarted.Id> done(List<GettingStarted.Step> steps) {
        return steps.stream().filter(GettingStarted.Step::done).map(GettingStarted.Step::id).toList();
    }

    private static GettingStarted.Step step(List<GettingStarted.Step> steps, GettingStarted.Id id) {
        return steps.stream().filter(s -> s.id() == id).findFirst().orElseThrow();
    }

    private static MockHttpServletRequestBuilder route() {
        return MockMvcRequestBuilders.get("/api/v1/home/getting-started");
    }

    private AccountPrincipal admin(Tenant t, UUID... units) {
        return new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.ADMINISTRATOR, Set.of(units));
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
        var steps = read(who(t, Role.COORDINATOR));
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
        assertThat(done(read(coordinator))).isEmpty();
        AccountFixtures.set(t.unitId(), null, "TOKEN_EXPIRED", "2026-12-01T00:00:00Z");
        assertThat(done(read(coordinator))).isEmpty();

        adminJdbc().update("update organization set logo_url = 'logo-x.png' where id = ?", t.orgId());
        adminJdbc().update("insert into organization_modality (organization_id, modality_id, active) values (?, ?, true)", t.orgId(), modality());
        everything(t, t.unitId());
        administrator(t, t.unitId(), "PENDING");
        adminJdbc().update("update unit_settings set payment_online_disabled = true, payment_account_id = null where unit_id = ?", t.unitId());

        var steps = read(coordinator);
        assertThat(done(steps)).containsExactlyElementsOf(ALL);
        assertThat(steps).extracting(GettingStarted.Step::unitId).containsOnlyNulls();
    }

    @Test
    @DisplayName("RF-CAD-05: CA3: a unidade desativada é ignorada: sem unidade ativa não há passos")
    void inactiveUnit() {
        var t = tenant();
        var coordinator = who(t, Role.COORDINATOR);
        everything(t, t.unitId());
        assertThat(read(coordinator)).isNotEmpty();
        adminJdbc().update("update unit set active = false where id = ?", t.unitId());
        assertThat(read(coordinator)).isEmpty();
        assertThat(read(admin(t, t.unitId()))).isEmpty();
    }

    @Test
    @DisplayName("RF-CAD-05: CA4: o Administrador recebe seis passos, só do que está no alcance dele; outra organização não marca e sem unidade não há passos")
    void administratorView() {
        var t = tenant();
        var other = tenant();
        everything(other, other.unitId());

        var steps = read(admin(t, t.unitId()));
        assertThat(steps).extracting(GettingStarted.Step::id).containsExactly(GettingStarted.Id.UNIT_DATA, GettingStarted.Id.PLANS,
                GettingStarted.Id.TEACHERS, GettingStarted.Id.CLASSES, GettingStarted.Id.STUDENTS, GettingStarted.Id.PIX_KEY);
        assertThat(done(steps)).isEmpty();
        everything(t, t.unitId());
        assertThat(done(read(admin(t, t.unitId())))).hasSize(6);
        assertThat(read(admin(t))).isEmpty();
        assertThat(read(admin(t, other.unitId()))).isEmpty();
    }

    @Test
    @DisplayName("RF-CAD-05: CA5: Professor e portal 403; sem sessão 401; unidade fora do alcance e a desativada não aparecem, vínculo sem unidade não vê nada; sem auditoria")
    void access() throws Exception {
        var t = tenant();
        var other = tenant();
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            assertThat(call(route(), who(t, role)).getResponse().getStatus()).as(role.name()).isEqualTo(403);
        }
        assertThat(raw(route(), null).getResponse().getStatus()).isEqualTo(401);
        var ok = call(route(), who(t, Role.ADMINISTRATOR)).getResponse();
        assertThat(ok.getStatus()).as(ok.getContentAsString()).isEqualTo(200);
        assertThat(ok.getContentAsString()).contains("\"UNIT_DATA\"", t.unitId().toString())
                .doesNotContain(other.unitId().toString());
        assertThat(call(route(), who(t, Role.COORDINATOR)).getResponse().getContentAsString()).doesNotContain(other.unitId().toString());
        assertThat(read(admin(t))).isEmpty();
        assertThat(read(admin(t, other.unitId()))).isEmpty();
        adminJdbc().update("update unit set active = false where id = ?", t.unitId());
        assertThat(call(route(), who(t, Role.COORDINATOR)).getResponse().getContentAsString()).doesNotContain(t.unitId().toString());
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ?", Integer.class, t.orgId())).isZero();
    }
}
