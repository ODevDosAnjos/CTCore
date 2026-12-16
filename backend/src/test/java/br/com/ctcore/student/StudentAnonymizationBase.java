package br.com.ctcore.student;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Codes;
import br.com.ctcore.identity.Role;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Dados e chamadas comuns dos testes de "Anonimizar aluno" (#120), com banco real. */
abstract class StudentAnonymizationBase extends StudentDataExportBase {
    static final String WORD = "{\"confirmation\":\"ANONIMIZAR\"}";

    @AfterEach
    void cleanAnonymization() {
        adminJdbc().update("delete from enrollment_draft");
        adminJdbc().update("delete from account_deletion_request");
        adminJdbc().update("delete from portal_request");
        adminJdbc().update("delete from reauth_token");
        adminJdbc().update("delete from account_session");
        adminJdbc().update("delete from account_two_factor");
    }

    /** Pessoa da gestão com sessão real e um token de reautenticação de ANONYMIZE_STUDENT. */
    class Staff {
        final AccountPrincipal who;
        final String reauth;
        final UUID session = UUID.randomUUID();

        Staff(Tenant t, Role role, UUID... units) {
            var base = manager(t, role, units);
            this.reauth = "reauth-" + base.accountId();
            adminJdbc().update("insert into account_session (id, account_id, token_hash, active_link_id, expires_at) values (?, ?, ?, ?, now() + interval '1 hour')",
                    session, base.accountId(), Codes.hash("session-" + base.accountId()), base.activeLinkId());
            this.who = new AccountPrincipal(base.accountId(), session, base.activeLinkId(), t.orgId(), role, Set.of(units));
            if (role == Role.COORDINATOR) adminJdbc().update("insert into account_two_factor (account_id, secret_encrypted, enabled_at) values (?, 'x', now())", base.accountId());
            token("ANONYMIZE_STUDENT", reauth);
        }

        void token(String action, String value) {
            adminJdbc().update("insert into reauth_token (account_id, session_id, action, token_hash, expires_at) values (?, ?, ?, ?, now() + interval '5 minutes')",
                    who.accountId(), session, action, Codes.hash(value));
        }
    }

    MockHttpServletResponse anonymize(Staff s, UUID student, String body, String token) throws Exception {
        var request = MockMvcRequestBuilders.post("/api/v1/students/" + student + "/anonymization").contentType("application/json").content(body);
        return call(token == null ? request : request.header("X-Reauth-Token", token), s.who).getResponse();
    }

    MockHttpServletResponse anonymize(Staff s, UUID student) throws Exception {
        return anonymize(s, student, WORD, s.reauth);
    }

    MockHttpServletResponse check(AccountPrincipal who, UUID student) throws Exception {
        return call(MockMvcRequestBuilders.get("/api/v1/students/" + student + "/anonymization-check"), who).getResponse();
    }

    String column(UUID student, String column) {
        return adminJdbc().queryForObject("select " + column + "::text from student where id = ?", String.class, student);
    }

    boolean anonymized(UUID student) {
        return adminJdbc().queryForObject("select anonymized_at is not null from student where id = ?", Boolean.class, student);
    }

    /** Ex-aluno adulto sem débito: matrícula encerrada e uma cobrança paga. */
    UUID former(Tenant t, UUID account) {
        UUID student = student(t, "Aluno Sintético", "1990-06-15", account);
        EnrollmentFixtures.enroll(adminJdbc(), t.orgId(), student, t.unitId(), "ENDED", 0, null);
        charge(t, student, "PAID", 15000);
        return student;
    }
}
