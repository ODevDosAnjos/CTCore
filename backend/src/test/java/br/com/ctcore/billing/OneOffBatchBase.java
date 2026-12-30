package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.student.EnrollmentFixtures;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.http.HttpMethod;
import org.springframework.mock.web.MockHttpServletResponse;

/** Apoio dos testes da cobrança avulsa em grupo (issue 1279): alunos, turmas e o corpo do pedido. Vencimentos fixos, longe de hoje. */
abstract class OneOffBatchBase extends ChargeActionsBase {
    protected record Klass(UUID id, UUID modality, UUID teacher) {}

    protected UUID enrolled(Tenant t, String name, String birth) {
        return enrolled(t, t.unitId(), name, birth);
    }

    protected UUID enrolled(Tenant t, UUID unit, String name, String birth) {
        UUID student = BillingFixtures.student(adminJdbc(), t.orgId(), unit, name, birth);
        BillingFixtures.modality(adminJdbc(), t.orgId(), unit, student, 15, 20000);
        return student;
    }

    /** Turma vazia da unidade: nasce com uma matrícula já encerrada, que não conta como aluno dela. */
    protected Klass klass(Tenant t, UUID unit) {
        UUID seed = BillingFixtures.student(adminJdbc(), t.orgId(), unit, "Ex-aluno", "1990-01-01");
        var e = EnrollmentFixtures.enroll(adminJdbc(), t.orgId(), seed, unit, "ENDED", 0, null);
        UUID modality = adminJdbc().queryForObject("select modality_id from training_class where id = ?", UUID.class, e.klass());
        return new Klass(e.klass(), modality, e.teacher());
    }

    /** Aluno novo na turma, com a situação dada; {@code principal} falso o põe na turma só como outro horário. */
    protected UUID member(Tenant t, Klass klass, String name, String birth, String status, boolean principal) {
        UUID unit = adminJdbc().queryForObject("select unit_id from training_class where id = ?", UUID.class, klass.id());
        UUID student = BillingFixtures.student(adminJdbc(), t.orgId(), unit, name, birth);
        UUID main = principal ? klass.id() : klass(t, unit).id();
        var e = EnrollmentFixtures.enroll(adminJdbc(), t.orgId(), student, unit, "ACTIVE", klass.modality(), main, principal ? null : klass.id(), klass.teacher());
        if (!status.equals("ACTIVE")) {
            adminJdbc().update("update enrollment_modality set status = ?, ended_at = case when ? = 'ENDED' then now() end, blocked_at = case when ? like 'BLOCKED%' then now() end "
                    + "where id = ?", status, status, status, e.row());
        }
        return student;
    }

    protected static String body(UUID request, UUID unit, UUID klass, List<UUID> students, String description, Object amount, String dueOn) {
        return "{" + (request == null ? "" : "\"requestId\":\"" + request + "\",") + (unit == null ? "" : "\"unitId\":\"" + unit + "\",")
                + (klass == null ? "" : "\"classId\":\"" + klass + "\",")
                + "\"studentIds\":" + (students == null ? "null" : students.stream().map(id -> id == null ? "null" : "\"" + id + "\"").collect(Collectors.joining(",", "[", "]")))
                + ",\"description\":" + (description == null ? "null" : "\"" + description + "\"") + ",\"amountCents\":" + amount
                + (dueOn == null ? "" : ",\"dueOn\":\"" + dueOn + "\"") + "}";
    }

    protected static String body(UUID request, UUID unit, UUID klass, UUID... students) {
        return body(request, unit, klass, Arrays.asList(students), "Exame de faixa", 12000, BillingFixtures.FAR_DUE);
    }

    protected MockHttpServletResponse post(String body, AccountPrincipal who) throws Exception {
        return send(HttpMethod.POST, "/charges/one-off", body, who);
    }

    /** Nada do lote ficou: nem cobrança, nem auditoria, nem o pedido. */
    protected void nothingStored() {
        assertThat(count("select count(*) from charge")).isZero();
        assertThat(count("select count(*) from audit_log where action = 'charge.created'")).isZero();
        assertThat(count("select count(*) from batch_request")).isZero();
    }
}
