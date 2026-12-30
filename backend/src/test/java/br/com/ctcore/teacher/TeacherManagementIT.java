package br.com.ctcore.teacher;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Codes;
import br.com.ctcore.identity.Role;
import br.com.ctcore.modality.Modalities;
import br.com.ctcore.organization.OrganizationBase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-ACE-27: a chave "Também faz gestão nesta unidade" do professor, com banco real. */
class TeacherManagementIT extends OrganizationBase {
    @Autowired ObjectMapper json;

    @BeforeEach
    @AfterEach
    void clean() {
        truncateCascade(adminJdbc(), "organization", "account");
    }

    private record Prof(UUID id, UUID account, UUID link, String email) {}

    private AccountPrincipal coordinator(Tenant t) {
        UUID account = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Coord', 'ACTIVE')", account, "coord-" + account + "@synthetic.example");
        return new AccountPrincipal(account, UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.COORDINATOR, Set.of(t.unitId()));
    }

    /** Professor ativo com conta no estado dado e vínculo de Professor ACTIVE (ou PENDING quando a conta ainda é convidada). */
    private Prof teacher(Tenant t, String accountStatus, UUID... units) {
        UUID id = UUID.randomUUID(), account = UUID.randomUUID(), link = UUID.randomUUID();
        String email = "prof-" + id + "@synthetic.example";
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Ana', ?)", account, email, accountStatus);
        adminJdbc().update("insert into teacher (id, organization_id, name, name_key, email, status, account_id) values (?, ?, 'Ana', ?, ?, 'ACTIVE', ?)",
                id, t.orgId(), Modalities.normalize("Ana"), email, account);
        adminJdbc().update("insert into account_link (id, account_id, organization_id, role, status) values (?, ?, ?, 'TEACHER', ?)", link, account, t.orgId(),
                accountStatus.equals("ACTIVE") ? "ACTIVE" : "PENDING");
        for (UUID unit : units) {
            adminJdbc().update("insert into teacher_unit (organization_id, teacher_id, unit_id) values (?, ?, ?)", t.orgId(), id, unit);
            adminJdbc().update("insert into account_link_unit (link_id, organization_id, unit_id) values (?, ?, ?)", link, t.orgId(), unit);
        }
        return new Prof(id, account, link, email);
    }

    private MockHttpServletResponse put(Prof p, boolean enabled, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.put("/api/v1/teachers/" + p.id() + "/management").contentType("application/json")
                .content("{\"enabled\":" + enabled + "}"), who).getResponse();
    }

    private JsonNode body(MockHttpServletResponse r) throws Exception {
        return json.readTree(r.getContentAsString());
    }

    private UUID adminLink(Prof p) {
        return adminJdbc().queryForList("select id from account_link where account_id = ? and role = 'ADMINISTRATOR'", UUID.class, p.account()).stream().findFirst().orElse(null);
    }

    private String status(UUID link) {
        return adminJdbc().queryForObject("select status from account_link where id = ?", String.class, link);
    }

    private Set<UUID> units(UUID link) {
        return Set.copyOf(adminJdbc().queryForList("select unit_id from account_link_unit where link_id = ?", UUID.class, link));
    }

    private int audits(Tenant t, String action) {
        return adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ? and action = ?", Integer.class, t.orgId(), action);
    }

    private JsonNode adminRow(Tenant t, AccountPrincipal who, Prof p) throws Exception {
        var list = json.readTree(call(MockMvcRequestBuilders.get("/api/v1/users"), who).getResponse().getContentAsString());
        for (JsonNode row : list.has("items") ? list.get("items") : list) if (row.path("email").asText().equals(p.email())) return row;
        return null;
    }

    @Test
    @DisplayName("CA3, CA5, CA12: conta ativa liga e vira Administrador ativo; o vínculo de Professor segue; repetir é idempotente")
    void activeAccountTurnsOn() throws Exception {
        var t = tenant();
        var c = coordinator(t);
        var p = teacher(t, "ACTIVE", t.unitId());
        var r = put(p, true, c);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        UUID link = adminLink(p);
        assertThat(status(link)).isEqualTo("ACTIVE");
        assertThat(units(link)).containsExactly(t.unitId());
        assertThat(status(p.link())).isEqualTo("ACTIVE");
        JsonNode management = body(r).get("management");
        assertThat(management.get("canChange").asBoolean()).isTrue();
        assertThat(management.get("enabled").asBoolean()).isTrue();
        assertThat(management.get("invitePending").asBoolean()).isFalse();
        assertThat(adminRow(t, c, p).get("units")).hasSize(1);
        // CA12
        assertThat(put(p, true, c).getStatus()).isEqualTo(200);
        assertThat(adminJdbc().queryForObject("select count(*) from account_link where account_id = ? and role = 'ADMINISTRATOR'", Integer.class, p.account())).isEqualTo(1);
        assertThat(audits(t, "teacher.management_enabled")).isEqualTo(1);
    }

    @Test
    @DisplayName("CA4, CA6: conta convidada liga com vínculo pendente e convite; desligar cancela o convite")
    void invitedAccountGetsInvite() throws Exception {
        var t = tenant();
        var c = coordinator(t);
        var p = teacher(t, "INVITED", t.unitId());
        var r = put(p, true, c);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        UUID link = adminLink(p);
        assertThat(status(link)).isEqualTo("PENDING");
        assertThat(adminJdbc().queryForObject("select count(*) from account_invite where link_id = ? and canceled_at is null and used_at is null", Integer.class, link)).isEqualTo(1);
        assertThat(body(r).get("management").get("invitePending").asBoolean()).isTrue();
        assertThat(body(r).get("management").get("enabled").asBoolean()).isTrue();
        assertThat(adminRow(t, c, p).get("status").asText()).isEqualTo("PENDING");
        var off = put(p, false, c);
        assertThat(off.getStatus()).as(off.getContentAsString()).isEqualTo(200);
        assertThat(status(link)).isEqualTo("ENDED");
        assertThat(adminJdbc().queryForObject("select count(*) from account_invite where link_id = ? and canceled_at is not null", Integer.class, link)).isEqualTo(1);
        assertThat(status(p.link())).isEqualTo("PENDING");
        // ligar de novo reabre o mesmo vínculo
        assertThat(put(p, true, c).getStatus()).isEqualTo(200);
        assertThat(adminLink(p)).isEqualTo(link);
        assertThat(status(link)).isEqualTo("PENDING");
    }

    @Test
    @DisplayName("CA6, CA7, CA11 (issue 1268, D7): desligar encerra o vínculo de Administrador, mesmo sendo o único, mantém o Professor, derruba as sessões "
            + "(issue 1286: o Professor não é gestão); auditoria nas duas direções")
    void turnsOff() throws Exception {
        var t = tenant();
        var c = coordinator(t);
        var p = teacher(t, "ACTIVE", t.unitId());
        assertThat(put(p, true, c).getStatus()).isEqualTo(200);
        UUID link = adminLink(p);
        adminJdbc().update("insert into account_session (id, account_id, token_hash, active_link_id, expires_at) values (?, ?, ?, ?, now() + interval '1 hour')",
                UUID.randomUUID(), p.account(), Codes.hash("s-" + UUID.randomUUID()), link);
        var r = put(p, false, c);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        assertThat(status(link)).isEqualTo("ENDED");
        assertThat(units(link)).isEmpty();
        assertThat(status(p.link())).isEqualTo("ACTIVE");
        assertThat(body(r).get("access").asText()).isEqualTo("ACTIVE");
        assertThat(body(r).get("management").get("enabled").asBoolean()).isFalse();
        // RN-ACE-20 e RN-ACE-23: saiu da administração, entra de novo; o vínculo de Professor não sustenta a sessão
        assertThat(adminJdbc().queryForObject("select count(*) from account_session where account_id = ?", Integer.class, p.account())).isZero();
        // desligar de novo não faz nada nem audita
        assertThat(put(p, false, c).getStatus()).isEqualTo(200);
        assertThat(audits(t, "teacher.management_enabled")).isEqualTo(1);
        assertThat(audits(t, "teacher.management_disabled")).isEqualTo(1);
        List<String> log = adminJdbc().queryForList("select coalesce(before_data::text, '') || coalesce(after_data::text, '') || unit_id::text from audit_log where organization_id = ? "
                + "and action like 'teacher.management_%'", String.class, t.orgId());
        assertThat(log).hasSize(2).allSatisfy(s -> assertThat(s).contains("enabled").doesNotContainIgnoringCase("code").doesNotContain(p.email()));
    }

    @Test
    @DisplayName("CA3: com 200 usuários de gestão ligar é 409 STAFF_LIMIT_REACHED e nada é criado")
    void staffLimit() throws Exception {
        var t = tenant();
        var c = coordinator(t);
        var p = teacher(t, "ACTIVE", t.unitId());
        adminJdbc().update("with a as (insert into account (id, email, name, status) select gen_random_uuid(), 'f' || g || '-' || ?::text || '@synthetic.example', "
                + "'F' || g, 'ACTIVE' from generate_series(1, 199) g returning id) "
                + "insert into account_link (account_id, organization_id, role, status) select id, ?, 'TEACHER', 'ACTIVE' from a", t.orgId().toString(), t.orgId());
        var r = put(p, true, c);
        assertThat(r.getStatus()).isEqualTo(409);
        assertThat(body(r).path("code").asText()).isEqualTo("STAFF_LIMIT_REACHED");
        assertThat(adminLink(p)).isNull();
        assertThat(audits(t, "teacher.management_enabled")).isZero();
    }
}
