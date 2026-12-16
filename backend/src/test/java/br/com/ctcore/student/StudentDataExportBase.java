package br.com.ctcore.student;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Dados e chamadas comuns dos testes de "Baixar dados" do aluno (#117), com banco real. */
abstract class StudentDataExportBase extends PortalRequestBase {
    static final String PORTAL = "/api/v1/portal/data-export";
    static final String AUDIT = "student.data_downloaded";

    @AfterEach
    void cleanExport() {
        adminJdbc().execute("truncate payment, charge, student_graduation, graduation_level cascade");
    }

    /** Pessoa da gestão sem linha no banco (como nos demais testes de rota), com as unidades dadas. */
    AccountPrincipal staff(Tenant t, Role role, UUID... units) {
        return new AccountPrincipal(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), t.orgId(), role, java.util.Set.of(units));
    }

    MockHttpServletResponse download(String path, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.get(path), who).getResponse();
    }

    MockHttpServletResponse ficha(UUID student, AccountPrincipal who) throws Exception {
        return download("/api/v1/students/" + student + "/data-export", who);
    }

    JsonNode students(MockHttpServletResponse response) throws Exception {
        return body(response).path("students");
    }

    /** Aluno com matrícula ativa e tudo o que o arquivo lista: graduação, cobrança paga e em aberto, pagamento e aceites (IP inteiro 203.0.113.77). */
    UUID full(Tenant t, String name, UUID account) {
        UUID student = student(t, name, "1990-01-01", account);
        var enrolled = EnrollmentFixtures.enroll(adminJdbc(), t.orgId(), student, t.unitId(), "ACTIVE", 0, null);
        UUID modality = adminJdbc().queryForObject("select modality_id from enrollment_modality where id = ?", UUID.class, enrolled.row());
        UUID author = account("autor-" + student + "@gestao.example");
        UUID level = adminJdbc().queryForList("select id from graduation_level where organization_id = ? and modality_id = ? and position = 0", UUID.class, t.orgId(), modality).stream().findFirst().orElse(null);
        if (level == null) adminJdbc().update("insert into graduation_level (id, organization_id, modality_id, position, name, color, max_degree, kids) values (?, ?, ?, 0, 'Faixa Azul', '#112233', 4, false)",
                level = UUID.randomUUID(), t.orgId(), modality);
        adminJdbc().update("insert into student_graduation (id, organization_id, student_id, modality_id, level_id, degree, achieved_on, origin, has_proof, registered_by_account_id) "
                + "values (?, ?, ?, ?, ?, 2, date '2024-03-10', true, false, ?)", UUID.randomUUID(), t.orgId(), student, modality, level, author);
        UUID paid = charge(t, student, "PAID", 15000), open = charge(t, student, "OPEN", 15000);
        adminJdbc().update("insert into payment (id, organization_id, charge_id, student_id, unit_id, amount_cents, fee_passed_cents, method, origin, paid_at, observation, external_id) "
                + "values (?, ?, ?, ?, ?, 15000, 120, 'PIX_MP', 'PORTAL', now(), 'OBS-INTERNA', 'EXT-SEGREDO-' || ?::text)", UUID.randomUUID(), t.orgId(), paid, student, t.unitId(), student);
        adminJdbc().update("insert into term_acceptance (id, organization_id, student_id, kind, event, version, account_id, ip) values (?, ?, ?, 'ENROLLMENT', 'ACCEPTED', 1, ?, '203.0.113.77')",
                UUID.randomUUID(), t.orgId(), student, author);
        adminJdbc().update("insert into modality_confirmation (id, organization_id, enrollment_modality_id, student_id, account_id, plan_id, plan_value_cents, ip) values (?, ?, ?, ?, ?, ?, 15000, '203.0.113.78')",
                UUID.randomUUID(), t.orgId(), enrolled.row(), student, author, enrolled.plan());
        return student;
    }

    UUID charge(Tenant t, UUID student, String status, long cents) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into charge (id, organization_id, unit_id, student_id, type, due_on, plan_cents, amount_cents, status, reason, description) "
                + "values (?, ?, ?, ?, 'ONE_OFF', date '2099-01-01', ?, ?, ?, 'MOTIVO-INTERNO', 'Camiseta')", id, t.orgId(), t.unitId(), student, cents, cents, status);
        return id;
    }

    int audits(String action, UUID org) {
        return adminJdbc().queryForObject("select count(*) from audit_log where action = ? and organization_id = ?", Integer.class, action, org);
    }

    int audits(String action) {
        return adminJdbc().queryForObject("select count(*) from audit_log where action = ?", Integer.class, action);
    }
}
