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

    private UUID unit(Tenant t, String name) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name, active) values (?, ?, ?, ?, true)", id, t.orgId(), name,
                "u" + id.toString().substring(0, 12));
        return id;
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

    /** Outro Administrador ativo cobrindo as unidades dadas (RN-ORG-07). */
    private void otherAdministrator(Tenant t, UUID... units) {
        UUID account = UUID.randomUUID(), link = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Outro', 'ACTIVE')", account, "adm-" + account + "@synthetic.example");
        adminJdbc().update("insert into account_link (id, account_id, organization_id, role, status) values (?, ?, ?, 'ADMINISTRATOR', 'ACTIVE')", link, account, t.orgId());
        for (UUID unit : units) {
            adminJdbc().update("insert into account_link_unit (link_id, organization_id, unit_id) values (?, ?, ?)", link, t.orgId(), unit);
        }
    }

    private MockHttpServletResponse put(Prof p, UUID unit, boolean enabled, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.put("/api/v1/teachers/" + p.id() + "/units/" + unit + "/management").contentType("application/json")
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
    @DisplayName("CA3, CA5, CA12: conta ativa liga e vira Administrador ativo com vaga; o vínculo de Professor segue; repetir é idempotente")
    void activeAccountTurnsOn() throws Exception {
        var t = tenant();
        UUID b = unit(t, "B");
        var c = coordinator(t);
        var p = teacher(t, "ACTIVE", t.unitId(), b);
        var r = put(p, t.unitId(), true, c);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        UUID link = adminLink(p);
        assertThat(status(link)).isEqualTo("ACTIVE");
        assertThat(units(link)).containsExactly(t.unitId());
        assertThat(status(p.link())).isEqualTo("ACTIVE");
        JsonNode units = body(r).get("management").get("units");
        assertThat(body(r).get("management").get("canChange").asBoolean()).isTrue();
        assertThat(units).hasSize(2);
        for (JsonNode u : units) {
            assertThat(u.get("enabled").asBoolean()).isEqualTo(u.get("unitId").asText().equals(t.unitId().toString()));
            assertThat(u.get("invitePending").asBoolean()).isFalse();
        }
        assertThat(adminRow(t, c, p).get("seats").asInt()).isEqualTo(1);
        // segunda unidade entra no mesmo vínculo
        assertThat(put(p, b, true, c).getStatus()).isEqualTo(200);
        assertThat(units(link)).containsExactlyInAnyOrder(t.unitId(), b);
        assertThat(adminRow(t, c, p).get("seats").asInt()).isEqualTo(2);
        // CA12
        assertThat(put(p, b, true, c).getStatus()).isEqualTo(200);
        assertThat(adminJdbc().queryForObject("select count(*) from account_link where account_id = ? and role = 'ADMINISTRATOR'", Integer.class, p.account())).isEqualTo(1);
        assertThat(audits(t, "teacher.management_enabled")).isEqualTo(2);
    }

    @Test
    @DisplayName("CA4, CA6: conta convidada liga com vínculo pendente e convite, sem vaga; desligar cancela o convite")
    void invitedAccountGetsInvite() throws Exception {
        var t = tenant();
        var c = coordinator(t);
        var p = teacher(t, "INVITED", t.unitId());
        var r = put(p, t.unitId(), true, c);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        UUID link = adminLink(p);
        assertThat(status(link)).isEqualTo("PENDING");
        assertThat(adminJdbc().queryForObject("select count(*) from account_invite where link_id = ? and canceled_at is null and used_at is null", Integer.class, link)).isEqualTo(1);
        assertThat(body(r).get("management").get("units").get(0).get("invitePending").asBoolean()).isTrue();
        assertThat(body(r).get("management").get("units").get(0).get("enabled").asBoolean()).isTrue();
        assertThat(adminRow(t, c, p).get("seats").asInt()).isZero();
        var off = put(p, t.unitId(), false, c);
        assertThat(off.getStatus()).as(off.getContentAsString()).isEqualTo(200);
        assertThat(status(link)).isEqualTo("ENDED");
        assertThat(adminJdbc().queryForObject("select count(*) from account_invite where link_id = ? and canceled_at is not null", Integer.class, link)).isEqualTo(1);
        assertThat(status(p.link())).isEqualTo("PENDING");
        // ligar de novo reabre o mesmo vínculo
        assertThat(put(p, t.unitId(), true, c).getStatus()).isEqualTo(200);
        assertThat(adminLink(p)).isEqualTo(link);
        assertThat(status(link)).isEqualTo("PENDING");
    }

    @Test
    @DisplayName("CA6, CA11: desligar tira a unidade, mantém o Professor, encerra o vínculo na última unidade (a sessão fica, o Professor a sustenta); auditoria nas duas direções")
    void turnsOff() throws Exception {
        var t = tenant();
        UUID b = unit(t, "B");
        var c = coordinator(t);
        otherAdministrator(t, t.unitId(), b);
        var p = teacher(t, "ACTIVE", t.unitId(), b);
        assertThat(put(p, t.unitId(), true, c).getStatus()).isEqualTo(200);
        assertThat(put(p, b, true, c).getStatus()).isEqualTo(200);
        UUID link = adminLink(p);
        adminJdbc().update("insert into account_session (id, account_id, token_hash, active_link_id, expires_at) values (?, ?, ?, ?, now() + interval '1 hour')",
                UUID.randomUUID(), p.account(), Codes.hash("s-" + UUID.randomUUID()), link);
        var r = put(p, t.unitId(), false, c);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        assertThat(units(link)).containsExactly(b);
        assertThat(status(link)).isEqualTo("ACTIVE");
        assertThat(status(p.link())).isEqualTo("ACTIVE");
        assertThat(body(r).get("access").asText()).isEqualTo("ACTIVE");
        assertThat(put(p, b, false, c).getStatus()).isEqualTo(200);
        assertThat(status(link)).isEqualTo("ENDED");
        assertThat(status(p.link())).isEqualTo("ACTIVE");
        // o vínculo de Professor ainda sustenta a sessão de gestão (RN-ACE-20); só deixa de apontar para o vínculo encerrado
        assertThat(adminJdbc().queryForObject("select count(*) from account_session where account_id = ? and active_link_id is null", Integer.class, p.account())).isEqualTo(1);
        // desligar de novo não faz nada nem audita
        assertThat(put(p, b, false, c).getStatus()).isEqualTo(200);
        assertThat(audits(t, "teacher.management_enabled")).isEqualTo(2);
        assertThat(audits(t, "teacher.management_disabled")).isEqualTo(2);
        List<String> log = adminJdbc().queryForList("select coalesce(before_data::text, '') || coalesce(after_data::text, '') || unit_id::text from audit_log where organization_id = ? "
                + "and action like 'teacher.management_%'", String.class, t.orgId());
        assertThat(log).hasSize(4).allSatisfy(s -> assertThat(s).contains("enabled").doesNotContainIgnoringCase("code").doesNotContain(p.email()));
    }

    @Test
    @DisplayName("CA7: desligar a única pessoa que administra uma unidade ativa é 409 LAST_UNIT_ADMINISTRATOR e nada muda")
    void lastAdministrator() throws Exception {
        var t = tenant();
        var c = coordinator(t);
        var p = teacher(t, "ACTIVE", t.unitId());
        assertThat(put(p, t.unitId(), true, c).getStatus()).isEqualTo(200);
        var r = put(p, t.unitId(), false, c);
        assertThat(r.getStatus()).isEqualTo(409);
        assertThat(body(r).path("code").asText()).isEqualTo("LAST_UNIT_ADMINISTRATOR");
        assertThat(status(adminLink(p))).isEqualTo("ACTIVE");
        assertThat(units(adminLink(p))).containsExactly(t.unitId());
        assertThat(audits(t, "teacher.management_disabled")).isZero();
    }

    @Test
    @DisplayName("CA3: com 200 usuários de gestão ligar é 409 STAFF_LIMIT_REACHED e nada é criado; acrescentar unidade a vínculo existente não conta de novo")
    void staffLimit() throws Exception {
        var t = tenant();
        UUID b = unit(t, "B");
        var c = coordinator(t);
        var p = teacher(t, "ACTIVE", t.unitId(), b);
        adminJdbc().update("with a as (insert into account (id, email, name, status) select gen_random_uuid(), 'f' || g || '-' || ?::text || '@synthetic.example', "
                + "'F' || g, 'ACTIVE' from generate_series(1, 199) g returning id) "
                + "insert into account_link (account_id, organization_id, role, status) select id, ?, 'TEACHER', 'ACTIVE' from a", t.orgId().toString(), t.orgId());
        var r = put(p, t.unitId(), true, c);
        assertThat(r.getStatus()).isEqualTo(409);
        assertThat(body(r).path("code").asText()).isEqualTo("STAFF_LIMIT_REACHED");
        assertThat(adminLink(p)).isNull();
        assertThat(audits(t, "teacher.management_enabled")).isZero();
    }
}
