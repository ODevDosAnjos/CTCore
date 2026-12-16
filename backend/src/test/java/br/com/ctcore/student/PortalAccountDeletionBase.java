package br.com.ctcore.student;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Dados e chamadas comuns dos testes de "Excluir minha conta" (#118), com banco real. */
abstract class PortalAccountDeletionBase extends PortalRequestBase {
    static final String PASSWORD = "Abcdefg1";
    static final String PATH = "/api/v1/portal/account-deletion";

    @Autowired PasswordEncoder encoder;

    @AfterEach
    void cleanDeletion() {
        truncateCascade(adminJdbc(), "account_deletion_request");
        adminJdbc().update("delete from charge");
        adminJdbc().update("delete from login_attempt");
        adminJdbc().update("delete from account_two_factor");
    }

    /** Conta com a senha de teste, no padrão {@code *.example} que a limpeza da base apaga. */
    UUID login(String email) {
        UUID id = account(email);
        adminJdbc().update("update account set password_hash = ? where id = ?", encoder.encode(PASSWORD), id);
        return id;
    }

    /** Vínculo de portal na organização, no estado dado. */
    void link(Tenant t, UUID account, Role role, String status) {
        adminJdbc().update("insert into account_link (id, account_id, organization_id, role, status) values (?, ?, ?, ?, ?)", UUID.randomUUID(), account, t.orgId(), role.name(), status);
    }

    /** Aluno adulto com conta, vínculo ativo e uma modalidade no estado dado ("ACTIVE" ou "ENDED"). */
    UUID adult(Tenant t, UUID account, String modalityStatus) {
        UUID student = student(t, "Aluno Sintético", "1990-01-01", account);
        EnrollmentFixtures.enroll(adminJdbc(), t.orgId(), student, t.unitId(), modalityStatus, 0, null);
        link(t, account, Role.STUDENT, "ACTIVE");
        return student;
    }

    void charge(Tenant t, UUID student, String status, long cents) {
        adminJdbc().update("insert into charge (id, organization_id, unit_id, student_id, type, due_on, amount_cents, status) values (?, ?, ?, ?, 'ONE_OFF', date '2099-01-01', ?, ?)",
                UUID.randomUUID(), t.orgId(), t.unitId(), student, cents, status);
    }

    /** Coordenador com conta e vínculo reais da organização. */
    AccountPrincipal coordinator(Tenant t) {
        return manager(t, Role.COORDINATOR, t.unitId());
    }

    MockHttpServletResponse preview(AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.get(PATH), who).getResponse();
    }

    MockHttpServletResponse ask(AccountPrincipal who, String body) throws Exception {
        return call(MockMvcRequestBuilders.post(PATH).contentType("application/json").content(body), who).getResponse();
    }

    String body(String confirmation, String password) {
        return "{\"confirmation\":\"" + confirmation + "\",\"password\":\"" + password + "\"}";
    }

    String valid() {
        return body("EXCLUIR", PASSWORD);
    }

    int open(UUID org, UUID account) {
        return adminJdbc().queryForObject("select count(*) from account_deletion_request where organization_id = ? and account_id = ? and status = 'OPEN'", Integer.class, org, account);
    }

    int total() {
        return adminJdbc().queryForObject("select count(*) from account_deletion_request", Integer.class);
    }

    int notifications() {
        return adminJdbc().queryForObject("select count(*) from notification where type = 'DATA_DELETION_REQUEST'", Integer.class);
    }
}
