package br.com.ctcore.organization;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Codes;
import br.com.ctcore.identity.Role;
import br.com.ctcore.identity.SessionCookie;
import jakarta.servlet.http.Cookie;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-ORG-06 (#609, issue 1268): o antigo Coordenador sai sem acesso ou, com a caixa marcada, fica Administrador da academia. */
class CoordinationTransferKeepAccessIT extends CoordinationTransferBase {
    @Autowired br.com.ctcore.permission.Permissions permissions;

    private List<String> roles(UUID account) {
        return adminJdbc().queryForList("select role || ':' || status from account_link where account_id = ?", String.class, account);
    }

    private int sessions(Member m) {
        return adminJdbc().queryForObject("select count(*) from account_session where id = ?", Integer.class, m.session);
    }

    private MockHttpServletResponse withSession(MockHttpServletRequestBuilder request, Member who) throws Exception {
        request.secure(true).cookie(new Cookie(SessionCookie.NAME, who.sessionToken))
                .with(org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf());
        return mvc.perform(request).andReturn().getResponse();
    }

    @Test
    @DisplayName("CA1 / CA2 / CA11 / CA17: com a caixa desmarcada, o vínculo do antigo termina, a sessão de gestão sai, a do portal fica e o e-mail sai")
    void withoutKeeping() throws Exception {
        var t = tenant();
        var a = new Member(t, Role.COORDINATOR, "ACTIVE");
        var b = new Member(t, Role.ADMINISTRATOR, "ACTIVE");
        UUID portalLink = UUID.randomUUID();
        UUID portalSession = UUID.randomUUID();
        adminJdbc().update("insert into account_link (id, account_id, organization_id, role, status) values (?, ?, ?, 'STUDENT', 'ACTIVE')", portalLink, a.account, t.orgId());
        adminJdbc().update("insert into account_session (id, account_id, token_hash, active_link_id, expires_at) values (?, ?, ?, ?, ?)",
                portalSession, a.account, Codes.hash("portal-" + a.account), portalLink,
                FixedClock.NOW.plus(Duration.ofHours(1)).atOffset(ZoneOffset.UTC));
        assertThat(withSession(MockMvcRequestBuilders.get("/api/v1/organization"), a).getStatus()).isEqualTo(200);

        var response = send(a, b.email, "TRANSFERIR", a.reauth);

        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(204);
        assertThat(b.role()).isEqualTo("COORDINATOR");
        assertThat(roles(a.account)).containsExactlyInAnyOrder("COORDINATOR:ENDED", "STUDENT:ACTIVE");
        assertThat(sessions(a)).isZero();
        assertThat(adminJdbc().queryForObject("select count(*) from account_session where id = ?", Integer.class, portalSession)).isEqualTo(1);
        assertThat(withSession(MockMvcRequestBuilders.get("/api/v1/organization"), a).getStatus()).isEqualTo(401);
        assertThat(emails(b.email)).isEqualTo(1);
        assertThat(audit(t).get(0).toString()).contains("\"keptAsAdministrator\": false").doesNotContain("seats");
    }

    @Test
    @DisplayName("CA3 / CA4 / CA9: com a caixa marcada, o antigo é Administrador da academia, reaproveita a linha encerrada, mantém a sessão e a auditoria registra a escolha")
    void keeping() throws Exception {
        var t = tenant();
        var a = new Member(t, Role.COORDINATOR, "ACTIVE");
        var b = new Member(t, Role.ADMINISTRATOR, "ACTIVE");
        adminJdbc().update("insert into account_link (account_id, organization_id, role, status, ends_on) values (?, ?, 'ADMINISTRATOR', 'ENDED', ?)", a.account, t.orgId(),
                LocalDate.ofInstant(FixedClock.NOW, ZoneOffset.UTC));

        var response = sendKeeping(a, b.email, "TRANSFERIR", a.reauth);

        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(204);
        assertThat(roles(a.account)).containsExactlyInAnyOrder("COORDINATOR:ENDED", "ADMINISTRATOR:ACTIVE");
        assertThat(adminJdbc().queryForList("select lu.unit_id from account_link_unit lu join account_link l on l.id = lu.link_id "
                + "where l.account_id = ? and l.status = 'ACTIVE'", UUID.class, a.account)).containsExactly(t.unitId());
        assertThat(sessions(a)).isEqualTo(1);
        var reachable = withSession(MockMvcRequestBuilders.get("/api/v1/units/reachable"), a);
        assertThat(reachable.getStatus()).isEqualTo(200);
        assertThat(reachable.getContentAsString()).contains(t.unitId().toString());
        String trail = audit(t).get(0).toString();
        assertThat(trail).contains("\"keptAsAdministrator\": true").doesNotContain("seats", a.reauth, "password");
    }

    @Test
    @DisplayName("CA5 / CA10: unidade no corpo, desta ou de outra academia, não tem efeito: sem a caixa, o antigo sai e nada do outro lado muda")
    void unitsInTheBodyAreIgnored() throws Exception {
        var t = tenant();
        var other = tenant();
        var a = new Member(t, Role.COORDINATOR, "ACTIVE");
        var b = new Member(t, Role.ADMINISTRATOR, "ACTIVE");

        var response = call(transfer(b.email, "TRANSFERIR", a.reauth,
                ",\"keepUnitIds\":[\"" + t.unitId() + "\",\"" + other.unitId() + "\"]"), a.principal()).getResponse();

        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(204);
        assertThat(roles(a.account)).containsExactly("COORDINATOR:ENDED");
        assertThat(adminJdbc().queryForObject("select count(*) from account_link_unit where unit_id = ?", Integer.class, other.unitId())).isZero();
        assertThat(audits(other)).isZero();
        assertThat(audit(t).get(0).toString()).doesNotContain(other.unitId().toString());
    }

    @Test
    @DisplayName("Issue 1268 (D7): o escolhido ser o único Administrador da academia não trava a transferência")
    void onlyAdministratorBecomesCoordinator() throws Exception {
        var t = tenant();
        var a = new Member(t, Role.COORDINATOR, "ACTIVE");
        var b = new Member(t, Role.ADMINISTRATOR, "ACTIVE");
        adminJdbc().update("insert into account_link_unit (link_id, organization_id, unit_id) values (?, ?, ?)", b.link, t.orgId(), t.unitId());

        assertThat(send(a, b.email, "TRANSFERIR", a.reauth).getStatus()).isEqualTo(204);
        assertThat(b.role()).isEqualTo("COORDINATOR");
        assertThat(b.units()).isEmpty();
    }

    @Test
    @DisplayName("Issue 1266 (RN-ASS-20): a rota do valor da vaga não existe mais; com sessão é 404 para qualquer perfil e sem sessão 401")
    void seatPriceIsGone() throws Exception {
        var t = tenant();
        for (Role role : List.of(Role.COORDINATOR, Role.ADMINISTRATOR, Role.TEACHER, Role.STUDENT)) {
            assertThat(call(MockMvcRequestBuilders.get("/api/v1/organization/admin-seat-price"), new Member(t, role, "ACTIVE").principal()).getResponse().getStatus())
                    .as(role.name()).isEqualTo(404);
        }
        assertThat(call(MockMvcRequestBuilders.get("/api/v1/organization/admin-seat-price"), null).getResponse().getStatus()).isEqualTo(401);
    }
}
