package br.com.ctcore.student;

import br.com.ctcore.notification.PortalNoticeFixtures;
import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.modality.Modalities;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-MAT-16 (#903): o pedido só vira Aprovado na transação que aplica a troca ou a matrícula; erro desfaz as duas coisas. */
class PortalRequestApplyIT extends PortalRequestBase {
    private record World(Tenant t, UUID acc, UUID student, Setup m, AccountPrincipal who, AccountPrincipal admin, String classId, String planId) {}

    private World world() throws Exception {
        Tenant t = tenant();
        UUID acc = account("aluno-" + UUID.randomUUID() + "@portal.example");
        UUID s = student(t, "Aluno Um", "1990-01-01", acc);
        Setup m = setup(t, s, 0);
        accepted(t, s, acc);
        var who = portal(t, acc, Role.STUDENT);
        String klass = body(request(who, s, classChange(m))).get("id").asText();
        String plan = body(request(who, s, planChange(m))).get("id").asText();
        return new World(t, acc, s, m, who, manager(t, Role.ADMINISTRATOR, t.unitId()), klass, plan);
    }

    private MockHttpServletResponse put(AccountPrincipal who, UUID student, UUID row, String what, String body) throws Exception {
        return call(MockMvcRequestBuilders.put("/api/v1/students/" + student + "/modalities/" + row + "/" + what).contentType("application/json").content(body), who).getResponse();
    }

    private static String classBody(Setup m, String requestId) {
        return "{\"primaryClassId\":\"" + m.otherClass() + "\",\"otherClassIds\":[]" + (requestId == null ? "" : ",\"portalRequestId\":\"" + requestId + "\"") + "}";
    }

    private static String planBody(Setup m, String requestId) {
        return "{\"planId\":\"" + m.otherPlan() + "\"" + (requestId == null ? "" : ",\"portalRequestId\":\"" + requestId + "\"") + "}";
    }

    private String status(String id) {
        return adminJdbc().queryForObject("select status from portal_request where id = ?", String.class, UUID.fromString(id));
    }

    private int mails(UUID account) {
        return adminJdbc().queryForObject("select count(*) from email_message where template = 'PORTAL_REQUEST' and to_email = (select email from account where id = ?)", Integer.class, account);
    }

    @Test
    @DisplayName("CA1, CA8: trocar a turma com portalRequestId muda a turma, aprova o pedido, audita as duas coisas e manda um e-mail; sem ele, o pedido não muda")
    void classChangeApproves() throws Exception {
        World w = world();
        PortalNoticeFixtures.link(adminJdbc(), w.t().orgId(), w.acc(), "STUDENT");
        assertThat(put(w.admin(), w.student(), w.m().row(), "class", classBody(w.m(), null)).getStatus()).isEqualTo(200);
        assertThat(status(w.classId())).isEqualTo("OPEN");
        assertThat(mails(w.acc())).isZero();
        adminJdbc().update("update enrollment_modality set primary_class_id = ? where id = ?", w.m().klass(), w.m().row());

        var ok = put(w.admin(), w.student(), w.m().row(), "class", classBody(w.m(), w.classId()));
        assertThat(ok.getStatus()).as(ok.getContentAsString()).isEqualTo(200);
        assertThat(adminJdbc().queryForObject("select primary_class_id from enrollment_modality where id = ?", UUID.class, w.m().row())).isEqualTo(w.m().otherClass());
        assertThat(status(w.classId())).isEqualTo("APPROVED");
        assertThat(adminJdbc().queryForObject("select decided_by_account_id from portal_request where id = ?", UUID.class, UUID.fromString(w.classId()))).isEqualTo(w.admin().accountId());
        assertThat(adminJdbc().queryForObject("select decided_at is not null from portal_request where id = ?", Boolean.class, UUID.fromString(w.classId()))).isTrue();
        assertThat(auditsOf("portal_request.approved", w.classId())).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where action = 'student.class_changed' and entity_id = ?", Integer.class, w.student().toString())).isEqualTo(2);
        assertThat(mails(w.acc())).isEqualTo(1);
        // #1288: o desfecho vira aviso do portal de quem pediu.
        assertThat(PortalNoticeFixtures.rows(adminJdbc(), "REQUEST_APPROVED")).singleElement().satisfies(n -> {
            assertThat(n.get("account_id")).isEqualTo(w.acc());
            assertThat(n.get("student_id")).isEqualTo(w.student());
            assertThat(n.get("modality_id")).isEqualTo(w.m().modality());
            assertThat(n.get("title")).isEqualTo("Pedido aprovado");
            assertThat(n.get("body")).isEqualTo("O seu pedido de troca de turma foi aprovado.");
        });
    }

    @Test
    @DisplayName("CA2: trocar o plano com portalRequestId agenda next_plan_id e aprova o pedido")
    void planChangeApproves() throws Exception {
        World w = world();
        var ok = put(w.admin(), w.student(), w.m().row(), "plan", planBody(w.m(), w.planId()));
        assertThat(ok.getStatus()).as(ok.getContentAsString()).isEqualTo(200);
        assertThat(adminJdbc().queryForObject("select next_plan_id from enrollment_modality where id = ?", UUID.class, w.m().row())).isEqualTo(w.m().otherPlan());
        assertThat(status(w.planId())).isEqualTo("APPROVED");
        assertThat(status(w.classId())).isEqualTo("OPEN");
        assertThat(auditsOf("portal_request.approved", w.planId())).isEqualTo(1);
        assertThat(mails(w.acc())).isEqualTo(1);
    }

    @Test
    @DisplayName("CA3: troca recusada (422) não grava nada e o pedido segue Aberto")
    void failedChangeKeepsRequestOpen() throws Exception {
        World w = world();
        adminJdbc().update("update training_class set status = 'INACTIVE' where id = ?", w.m().otherClass());
        var bad = put(w.admin(), w.student(), w.m().row(), "class", classBody(w.m(), w.classId()));
        assertThat(bad.getStatus()).isEqualTo(422);
        assertThat(status(w.classId())).isEqualTo("OPEN");
        assertThat(adminJdbc().queryForObject("select primary_class_id from enrollment_modality where id = ?", UUID.class, w.m().row())).isEqualTo(w.m().klass());
        assertThat(auditsOf("portal_request.approved", w.classId())).isZero();
        assertThat(mails(w.acc())).isZero();
    }

    @Test
    @DisplayName("CA6: pedido de outro tipo ou de outro aluno, 422 em portalRequestId; já decidido, 409 REQUEST_NOT_OPEN; inexistente, 404; nada é gravado")
    void requestChecks() throws Exception {
        World w = world();
        var wrongKind = put(w.admin(), w.student(), w.m().row(), "class", classBody(w.m(), w.planId()));
        assertThat(wrongKind.getStatus()).isEqualTo(422);
        assertThat(wrongKind.getContentAsString()).contains("portalRequestId");
        UUID otherAcc = account("outro-" + UUID.randomUUID() + "@portal.example");
        UUID other = student(w.t(), "Aluno Dois", "1990-01-01", otherAcc);
        Setup om = setup(w.t(), other, 0);
        accepted(w.t(), other, otherAcc);
        String foreign = body(request(portal(w.t(), otherAcc, Role.STUDENT), other, classChange(om))).get("id").asText();
        assertThat(put(w.admin(), w.student(), w.m().row(), "class", classBody(w.m(), foreign)).getStatus()).isEqualTo(422);
        assertThat(put(w.admin(), w.student(), w.m().row(), "class", classBody(w.m(), UUID.randomUUID().toString())).getStatus()).isEqualTo(404);
        assertThat(adminJdbc().queryForObject("select primary_class_id from enrollment_modality where id = ?", UUID.class, w.m().row())).isEqualTo(w.m().klass());

        assertThat(manage("POST", "/" + w.classId() + "/refuse", w.admin(), "{\"reason\":\"NO_VACANCY\"}").getStatus()).isEqualTo(200);
        var decided = put(w.admin(), w.student(), w.m().row(), "class", classBody(w.m(), w.classId()));
        assertThat(decided.getStatus()).isEqualTo(409);
        assertThat(decided.getContentAsString()).contains("REQUEST_NOT_OPEN");
        assertThat(status(w.classId())).isEqualTo("REFUSED");
        assertThat(adminJdbc().queryForObject("select primary_class_id from enrollment_modality where id = ?", UUID.class, w.m().row())).isEqualTo(w.m().klass());
    }

    @Test
    @DisplayName("CA14: outra organização (404), Administrador de outra unidade (403 ou 404) e Professor (403) não aprovam o pedido por nenhum caminho; nada é gravado")
    void isolation() throws Exception {
        World w = world();
        UUID unitB = secondUnit(w.t());
        var otherUnit = manager(w.t(), Role.ADMINISTRATOR, unitB);
        var outsider = manager(tenant(), Role.COORDINATOR);
        var teacher = who(w.t(), Role.TEACHER);
        for (AccountPrincipal who : new AccountPrincipal[] {otherUnit, outsider}) {
            assertThat(put(who, w.student(), w.m().row(), "class", classBody(w.m(), w.classId())).getStatus()).isIn(403, 404);
            assertThat(put(who, w.student(), w.m().row(), "plan", planBody(w.m(), w.planId())).getStatus()).isIn(403, 404);
        }
        assertThat(put(teacher, w.student(), w.m().row(), "class", classBody(w.m(), w.classId())).getStatus()).isEqualTo(403);
        assertThat(put(teacher, w.student(), w.m().row(), "plan", planBody(w.m(), w.planId())).getStatus()).isEqualTo(403);
        assertThat(conclude(otherUnit, w.student(), "{\"modalities\":[],\"units\":[],\"portalRequestId\":\"" + w.classId() + "\"}").getStatus()).isGreaterThanOrEqualTo(400);
        assertThat(conclude(teacher, w.student(), "{\"modalities\":[],\"units\":[],\"portalRequestId\":\"" + w.classId() + "\"}").getStatus()).isEqualTo(403);
        assertThat(requests("status = 'OPEN'")).isEqualTo(2);
        assertThat(adminJdbc().queryForObject("select primary_class_id from enrollment_modality where id = ?", UUID.class, w.m().row())).isEqualTo(w.m().klass());
    }

    private MockHttpServletResponse conclude(AccountPrincipal who, UUID student, String body) throws Exception {
        return call(MockMvcRequestBuilders.post("/api/v1/students/" + student + "/enrollment/conclude").contentType("application/json").content(body), who).getResponse();
    }

    /** Modalidade `kind` oferecida na unidade, com turma e plano ativos; unidade com vencimento no dia 5. */
    private UUID[] offer(Tenant t, int kind) {
        return offer(t, t.unitId(), kind);
    }

    private UUID[] offer(Tenant t, UUID unit, int kind) {
        var db = adminJdbc();
        UUID modality = EnrollmentFixtures.modality(db, t.orgId(), kind);
        UUID klass = EnrollmentFixtures.klass(db, t.orgId(), unit, modality, EnrollmentFixtures.teacher(db, t.orgId(), null));
        UUID plan = UUID.randomUUID();
        db.update("insert into plan (id, organization_id, unit_id, modality_id, age_range_id, name, name_key, value_cents, status) values (?, ?, ?, ?, ?, ?, ?, 20000, 'ACTIVE')",
                plan, t.orgId(), unit, modality, EnrollmentFixtures.planAgeRange(db, t.orgId(), plan), "Plano " + plan, Modalities.normalize("Plano " + plan));
        db.update("insert into unit_settings (organization_id, unit_id) values (?, ?) on conflict do nothing", t.orgId(), unit);
        db.update("update unit_settings set due_day = 5 where unit_id = ?", unit);
        return new UUID[] {modality, klass, plan};
    }

    private String enrollment(Tenant t, UUID[] o, String requestId) {
        return enrollment(t.unitId(), o, requestId);
    }

    private String enrollment(UUID unit, UUID[] o, String requestId) {
        return "{\"modalities\":[{\"unitId\":\"" + unit + "\",\"modalityId\":\"" + o[0] + "\",\"primaryClassId\":\"" + o[1] + "\",\"otherClassIds\":[],\"planId\":\"" + o[2] + "\"}],"
                + "\"units\":[{\"unitId\":\"" + unit + "\",\"feeExempt\":false}]" + (requestId == null ? "" : ",\"portalRequestId\":\"" + requestId + "\"") + "}";
    }

    @Test
    @DisplayName("CA4, CA5: concluir a matrícula com portalRequestId aprova a nova modalidade; modalidade diferente da pedida, 422 sem criar nada; sem concluir, o pedido segue Aberto")
    void conclusionApproves() throws Exception {
        Tenant t = tenant();
        UUID acc = account("aluno-" + UUID.randomUUID() + "@portal.example");
        UUID s = student(t, "Aluno Um", "1990-01-01", acc);
        setup(t, s, 0);
        accepted(t, s, acc);
        UUID[] wanted = offer(t, 1);
        UUID[] other = offer(t, 2);
        var admin = manager(t, Role.ADMINISTRATOR, t.unitId());
        String id = body(request(portal(t, acc, Role.STUDENT), s, "{\"kind\":\"NEW_MODALITY\",\"targetUnitId\":\"" + t.unitId() + "\",\"targetModalityId\":\"" + wanted[0] + "\"}")).get("id").asText();
        assertThat(status(id)).isEqualTo("OPEN");
        int rows = adminJdbc().queryForObject("select count(*) from enrollment_modality where student_id = ?", Integer.class, s);

        var wrong = conclude(admin, s, enrollment(t, other, id));
        assertThat(wrong.getStatus()).as(wrong.getContentAsString()).isEqualTo(422);
        assertThat(wrong.getContentAsString()).contains("portalRequestId");
        assertThat(status(id)).isEqualTo("OPEN");
        assertThat(adminJdbc().queryForObject("select count(*) from enrollment_modality where student_id = ?", Integer.class, s)).isEqualTo(rows);

        var ok = conclude(admin, s, enrollment(t, wanted, id));
        assertThat(ok.getStatus()).as(ok.getContentAsString()).isEqualTo(201);
        assertThat(status(id)).isEqualTo("APPROVED");
        assertThat(adminJdbc().queryForObject("select count(*) from enrollment_modality where student_id = ?", Integer.class, s)).isEqualTo(rows + 1);
        assertThat(adminJdbc().queryForObject("select count(*) from charge where student_id = ?", Integer.class, s)).isGreaterThan(0);
        assertThat(auditsOf("portal_request.approved", id)).isEqualTo(1);
        assertThat(mails(acc)).isEqualTo(1);
    }

    @Test
    @DisplayName("#1179 CA3: o Administrador da unidade de destino aprova o pedido de aluno que treina só em outra unidade; o da unidade de origem, não")
    void targetUnitApproves() throws Exception {
        Tenant t = tenant();
        UUID acc = account("aluno-" + UUID.randomUUID() + "@portal.example");
        UUID s = student(t, "Aluno Um", "1990-01-01", acc);
        setup(t, s, 0);
        accepted(t, s, acc);
        UUID unitB = secondUnit(t);
        UUID[] wanted = offer(t, unitB, 1);
        String id = body(request(portal(t, acc, Role.STUDENT), s, "{\"kind\":\"NEW_MODALITY\",\"targetUnitId\":\"" + unitB + "\",\"targetModalityId\":\"" + wanted[0] + "\"}")).get("id").asText();
        String conclusion = enrollment(unitB, wanted, id);

        assertThat(conclude(manager(t, Role.ADMINISTRATOR, t.unitId()), s, conclusion).getStatus()).isEqualTo(403);
        assertThat(status(id)).isEqualTo("OPEN");

        var ok = conclude(manager(t, Role.ADMINISTRATOR, unitB), s, conclusion);
        assertThat(ok.getStatus()).as(ok.getContentAsString()).isEqualTo(201);
        assertThat(status(id)).isEqualTo("APPROVED");
        assertThat(adminJdbc().queryForObject("select count(*) from enrollment_modality where student_id = ? and unit_id = ?", Integer.class, s, unitB)).isEqualTo(1);
    }
}
