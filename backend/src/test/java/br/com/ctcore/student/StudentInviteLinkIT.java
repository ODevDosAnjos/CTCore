package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Codes;
import br.com.ctcore.identity.Role;
import br.com.ctcore.organization.OrganizationBase;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-ACE-26 (issue 730): copiar o link do convite do responsável e do aluno adulto, com o limite conjunto do reenvio. */
class StudentInviteLinkIT extends OrganizationBase {
    static final String G1_CPF = "52998224725";
    static final String ADULT_EMAIL = "adulto@ficticia.example";
    @Autowired ObjectMapper json;

    private AccountPrincipal real(AccountPrincipal p) {
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", p.accountId(), p.accountId() + "@gestao.example");
        return p;
    }

    private AccountPrincipal coordinator(Tenant t) {
        return real(who(t, Role.COORDINATOR));
    }

    private AccountPrincipal admin(Tenant t, UUID... units) {
        return real(new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.ADMINISTRATOR, Set.of(units)));
    }

    private MockHttpServletResponse post(String path, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.post("/api/v1/students" + path).contentType("application/json").content("{}"), who).getResponse();
    }

    private String create(Tenant t, AccountPrincipal who, int age) throws Exception {
        ObjectNode s = json.createObjectNode().put("registeredUnitId", t.unitId().toString()).put("name", "Aluno Ficticio")
                .put("birthDate", LocalDate.now().minusYears(age).minusDays(30).toString()).put("postalCode", "01001000").put("street", "Rua Fictícia")
                .put("number", "10").put("district", "Centro").put("city", "São Paulo").put("state", "SP");
        if (age >= 18) s.put("cpf", "39053344705").put("email", ADULT_EMAIL).put("phone", "11912345678");
        else s.putArray("guardians").add(json.createObjectNode().put("name", "Resp Um").put("cpf", G1_CPF).put("email", "r1@ficticia.example")
                .put("phone", "(11) 98765-4321"));
        var r = call(MockMvcRequestBuilders.post("/api/v1/students").contentType("application/json").content(s.toString()), who).getResponse();
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(201);
        return json.readTree(r.getContentAsString()).get("id").asText();
    }

    private String guardianId(String studentId) {
        return adminJdbc().queryForObject("select g.id::text from guardian g join student_guardian sg on sg.guardian_id = g.id where sg.student_id = ?::uuid",
                String.class, studentId);
    }

    /** Aluno adulto com convite pendente, pelo caminho real: o cadastro rápido liga a conta e não envia e-mail (RN-ACE-28). */
    private String invitedAdult(Tenant t, AccountPrincipal who) throws Exception {
        ObjectNode b = json.createObjectNode().put("unitId", t.unitId().toString());
        b.putArray("rows").addObject().put("name", "Adulto Ficticio").put("birthDate", LocalDate.now().minusYears(30).toString()).put("email", ADULT_EMAIL);
        var r = call(MockMvcRequestBuilders.post("/api/v1/students/quick-registration").contentType("application/json").content(b.toString()), who).getResponse();
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(201);
        return json.readTree(r.getContentAsString()).at("/students/0/id").asText();
    }

    /** O aluno aceita pela rota pública, com o link copiado da ficha. */
    private void accept(String studentId, AccountPrincipal who) throws Exception {
        String code = copied(post("/" + studentId + "/portal-invite/link", who)).get("link").asText().replaceAll(".*/convite/", "");
        var r = call(MockMvcRequestBuilders.post("/api/v1/auth/invitations/" + code + "/accept").contentType("application/json")
                .content("{\"password\":\"Senha-Forte-123\"}"), null).getResponse();
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
    }

    private long count(String sql, Object... args) {
        return adminJdbc().queryForObject(sql, Long.class, args);
    }

    private JsonNode copied(MockHttpServletResponse r) throws Exception {
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        assertThat(r.getHeader("Cache-Control")).contains("no-store");
        return json.readTree(r.getContentAsString());
    }

    private int invitationStatus(String code) throws Exception {
        return call(MockMvcRequestBuilders.get("/api/v1/auth/invitations/" + code), null).getResponse().getStatus();
    }

    @Test
    @DisplayName("CA2, CA7: copiar o link do responsável cancela o convite anterior, vale 7 dias, guarda só o hash, audita como reenvio e não envia e-mail")
    void copiesGuardianLink() throws Exception {
        Tenant t = tenant();
        AccountPrincipal who = coordinator(t);
        String id = create(t, who, 8), g = guardianId(id);
        long mails = count("select count(*) from email_message");
        String path = "/" + id + "/guardians/" + g + "/invite/link";
        JsonNode first = copied(post(path, who));
        JsonNode second = copied(post(path, who));
        String code1 = first.get("link").asText().replaceAll(".*/convite/", ""), code2 = second.get("link").asText().replaceAll(".*/convite/", "");
        assertThat(second.get("link").asText()).contains("/convite/").endsWith(code2);
        assertThat(OffsetDateTime.parse(second.get("expiresAt").asText())).isAfter(OffsetDateTime.now().plusDays(6)).isBefore(OffsetDateTime.now().plusDays(8));
        assertThat(invitationStatus(code1)).isNotEqualTo(200);
        assertThat(invitationStatus(code2)).isEqualTo(200);
        assertThat(count("select count(*) from account_invite where code_hash = ?", Codes.hash(code2))).isEqualTo(1);
        assertThat(count("select count(*) from account_invite where code_hash = ?", code2)).isZero();
        assertThat(count("select count(*) from email_message")).isEqualTo(mails);
        var rows = adminJdbc().queryForList("select entity_id || coalesce(after_data::text, '') from audit_log where organization_id = ? and action = 'student.guardian_invite_resent'",
                String.class, t.orgId());
        assertThat(rows).hasSize(2);
        for (String row : rows) assertThat(row).contains(id).contains(g).contains("\"channel\"").contains("copy").doesNotContain(code2).doesNotContain("ficticia.example");
        assertThat(count("select count(*) from audit_log where after_data::text like ? or before_data::text like ?", "%" + code2 + "%", "%" + code2 + "%")).isZero();
    }

    @Test
    @DisplayName("CA3, CA7: o aluno adulto com acesso pendente copia o link pela rota do aluno")
    void copiesStudentLink() throws Exception {
        Tenant t = tenant();
        AccountPrincipal who = coordinator(t);
        String id = invitedAdult(t, who);
        JsonNode body = copied(post("/" + id + "/portal-invite/link", who));
        String code = body.get("link").asText().replaceAll(".*/convite/", "");
        assertThat(invitationStatus(code)).isEqualTo(200);
        assertThat(count("select count(*) from account_invite where code_hash = ? and resend", Codes.hash(code))).isEqualTo(1);
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'student.invite_resent' and after_data::text like '%copy%'", t.orgId())).isEqualTo(1);
        assertThat(count("select count(*) from email_message where to_email = ?", ADULT_EMAIL)).isZero();
    }

    @Test
    @DisplayName("CA4: três ações entre e-mail e cópia no dia, em qualquer mistura, e a quarta dá 429")
    void sharesDailyLimit() throws Exception {
        Tenant t = tenant();
        AccountPrincipal who = coordinator(t);
        String id = create(t, who, 8), g = guardianId(id);
        assertThat(post("/" + id + "/guardians/" + g + "/invite", who).getStatus()).isEqualTo(204);
        copied(post("/" + id + "/guardians/" + g + "/invite/link", who));
        assertThat(post("/" + id + "/guardians/" + g + "/invite", who).getStatus()).isEqualTo(204);
        assertThat(post("/" + id + "/guardians/" + g + "/invite/link", who).getStatus()).isEqualTo(429);
        assertThat(post("/" + id + "/guardians/" + g + "/invite", who).getStatus()).isEqualTo(429);
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'student.guardian_invite_resent' and after_data::text like '%email%'", t.orgId())).isEqualTo(2);
    }

    @Test
    @DisplayName("CA6: acesso ativo dá 409 e nenhum convite novo; aluno menor na rota do aluno dá 409")
    void rejectsActiveAndMinor() throws Exception {
        Tenant t = tenant();
        AccountPrincipal who = coordinator(t);
        String minor = create(t, who, 8), g = guardianId(minor), noAccess = create(t, who, 31), adult = invitedAdult(t, who);
        accept(adult, who);
        long invites = count("select count(*) from account_invite");
        adminJdbc().update("update account_link set status = 'ACTIVE' where account_id in (select id from account where email = 'r1@ficticia.example')");
        assertThat(post("/" + minor + "/guardians/" + g + "/invite/link", who).getStatus()).isEqualTo(409);
        assertThat(post("/" + minor + "/portal-invite/link", who).getStatus()).isEqualTo(409);
        assertThat(post("/" + noAccess + "/portal-invite/link", who).getContentAsString()).contains("\"CONFLICT\"");
        var active = post("/" + adult + "/portal-invite/link", who);
        assertThat(active.getStatus()).isEqualTo(409);
        assertThat(active.getContentAsString()).contains("ALREADY_LINKED");
        assertThat(count("select count(*) from account_invite")).isEqualTo(invites);
    }

    @Test
    @DisplayName("CA5: perfis sem permissão 403, sem sessão 401, Administrador sem alcance e outra organização 404")
    void permissionsAndIsolation() throws Exception {
        Tenant t = tenant();
        AccountPrincipal who = coordinator(t);
        String id = create(t, who, 8), g = guardianId(id);
        String adult = invitedAdult(t, who);
        UUID other = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name) values (?, ?, 'Outra', ?)", other, t.orgId(), "u" + other.toString().substring(0, 12));
        Tenant outside = tenant();
        long invites = count("select count(*) from account_invite");
        for (String path : new String[]{"/" + id + "/guardians/" + g + "/invite/link", "/" + adult + "/portal-invite/link"}) {
            for (Role role : new Role[]{Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
                assertThat(post(path, who(t, role)).getStatus()).as(path + role).isEqualTo(403);
            }
            assertThat(post(path, null).getStatus()).as(path).isEqualTo(401);
            assertThat(post(path, admin(t, other)).getStatus()).as(path).isEqualTo(404);
            assertThat(post(path, coordinator(outside)).getStatus()).as(path).isEqualTo(404);
        }
        assertThat(count("select count(*) from account_invite")).isEqualTo(invites);
    }

    @Test
    @DisplayName("RN-ACE-26: a ficha da gestão traz portalAccess do aluno adulto e nada para o menor ou sem conta")
    void recordShowsPortalAccess() throws Exception {
        Tenant t = tenant();
        AccountPrincipal who = coordinator(t);
        String adult = create(t, who, 30), minor = create(t, who, 8);
        JsonNode none = json.readTree(call(MockMvcRequestBuilders.get("/api/v1/students/" + adult + "/record"), who).getResponse().getContentAsString());
        assertThat(none.has("portalAccess")).isFalse();
        String invited = invitedAdult(t, who);
        JsonNode pending = json.readTree(call(MockMvcRequestBuilders.get("/api/v1/students/" + invited + "/record"), who).getResponse().getContentAsString());
        assertThat(pending.get("portalAccess").asText()).isEqualTo("PENDING");
        JsonNode child = json.readTree(call(MockMvcRequestBuilders.get("/api/v1/students/" + minor + "/record"), who).getResponse().getContentAsString());
        assertThat(child.has("portalAccess")).isFalse();
    }
}
