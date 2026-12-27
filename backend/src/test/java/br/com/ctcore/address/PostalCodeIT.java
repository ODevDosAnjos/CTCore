package br.com.ctcore.address;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.db.PostgresIT;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.organization.OrganizationBase;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-MAT-25 (#894): consulta de CEP só para a gestão, sem dado de organização e sem auditoria. */
class PostalCodeIT extends OrganizationBase {

    @AfterEach
    void clean() {
        PostgresIT.truncateCascade(adminJdbc(), "organization", "account");
    }

    private int status(String cep, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.get("/api/v1/postal-codes/" + cep), who).getResponse().getStatus();
    }

    @Test
    @DisplayName("CA7, CA12: 200 com os quatro campos (com e sem hífen), 404 não achado, 400 inválido, 403 por perfil, 401 sem sessão")
    void statusByProfile() throws Exception {
        var t = tenant();
        var admin = who(t, Role.ADMINISTRATOR);
        var res = call(MockMvcRequestBuilders.get("/api/v1/postal-codes/01001000"), admin).getResponse();
        assertThat(res.getStatus()).isEqualTo(200);
        assertThat(res.getContentAsString()).contains("\"street\":\"Praça da Sé\"").contains("\"district\":\"Sé\"")
                .contains("\"city\":\"São Paulo\"").contains("\"state\":\"SP\"");
        assertThat(status("01001-000", who(t, Role.COORDINATOR))).isEqualTo(200);
        assertThat(status("00000000", admin)).isEqualTo(404);
        assertThat(status("123", admin)).isEqualTo(400);
        for (Role r : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) assertThat(status("01001000", who(t, r))).isEqualTo(403);
        assertThat(status("01001000", null)).isEqualTo(401);
    }

    @Test
    @DisplayName("CA7: a resposta é a mesma para organizações diferentes e a consulta não grava na auditoria")
    void noOrganizationDataAndNoAudit() throws Exception {
        var a = tenant();
        var b = tenant();
        long before = adminJdbc().queryForObject("select count(*) from audit_log", Long.class);
        String ra = call(MockMvcRequestBuilders.get("/api/v1/postal-codes/20040020"), who(a, Role.ADMINISTRATOR)).getResponse().getContentAsString();
        String rb = call(MockMvcRequestBuilders.get("/api/v1/postal-codes/20040020"), who(b, Role.ADMINISTRATOR)).getResponse().getContentAsString();
        assertThat(ra).isEqualTo(rb);
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log", Long.class)).isEqualTo(before);
    }
}
