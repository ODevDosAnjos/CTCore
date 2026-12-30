package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** Issue 799 (CA7, CA8): troca de turma em lote, tudo ou nada, permissão, faixa etária (RN-MAT-23, com confirmação) e isolamento. */
@Import(PortalClock.class)
class StudentClassChangeBatchIT extends PortalRequestBase {
    private MockHttpServletResponse change(AccountPrincipal who, UUID klass, UUID... students) throws Exception {
        return confirmedChange(who, klass, "", students);
    }

    private MockHttpServletResponse confirmedChange(AccountPrincipal who, UUID klass, String confirmations, UUID... students) throws Exception {
        String ids = String.join("\",\"", java.util.Arrays.stream(students).map(UUID::toString).toList());
        return call(MockMvcRequestBuilders.post("/api/v1/students/class-change").contentType("application/json")
                .content("{\"studentIds\":[\"" + ids + "\"],\"classId\":\"" + klass + "\",\"ageConfirmations\":[" + confirmations + "]}"), who).getResponse();
    }

    /** O que a gestão viu na lista: aluno, idade e a faixa 4 a 12 da turma. */
    private static String seen(Setup s, int age) {
        return "{\"studentId\":\"" + s.student() + "\",\"studentAge\":" + age + ",\"minAge\":4,\"maxAge\":12}";
    }

    private UUID primary(Setup s) {
        return adminJdbc().queryForObject("select primary_class_id from enrollment_modality where id = ?", UUID.class, s.row());
    }

    /** Outro aluno matriculado na mesma turma de origem. */
    private Setup mate(Tenant t, Setup first) {
        UUID student = student(t, "Aluno Dois", "1990-01-01", null);
        UUID teacher = EnrollmentFixtures.teacher(adminJdbc(), t.orgId(), null);
        var e = EnrollmentFixtures.enroll(adminJdbc(), t.orgId(), student, t.unitId(), "ACTIVE", first.modality(), first.klass(), first.otherClass(), teacher);
        return new Setup(student, e.row(), first.modality(), first.klass(), e.plan(), first.otherClass(), null);
    }

    @Test
    @DisplayName("CA7: troca a principal de todos, não repete a nova principal nos outros horários, conta quem já estava e audita")
    void changes() throws Exception {
        Tenant t = tenant();
        Setup a = setup(t, student(t, "Aluno Um", "1990-01-01", null), 0);
        Setup b = mate(t, a);
        var admin = manager(t, Role.ADMINISTRATOR, t.unitId());
        var r = change(admin, a.otherClass(), a.student(), b.student());
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        assertThat(body(r).get("changed").asInt()).isEqualTo(2);
        assertThat(primary(a)).isEqualTo(a.otherClass());
        assertThat(primary(b)).isEqualTo(a.otherClass());
        assertThat(adminJdbc().queryForObject("select count(*) from enrollment_modality_class where modality_row_id = ?", Integer.class, b.row())).isZero();
        assertThat(auditsOf("student.class_changed", a.student().toString())).isEqualTo(1);
        assertThat(body(change(admin, a.otherClass(), a.student())).get("unchanged").asInt()).isEqualTo(1);
        assertThat(auditsOf("student.class_changed", a.student().toString())).isEqualTo(1);
    }

    @Test
    @DisplayName("CA8: um sem a modalidade dá 400 em studentIds[n] e ninguém troca")
    void allOrNothing() throws Exception {
        Tenant t = tenant();
        Setup a = setup(t, student(t, "Aluno Um", "1990-01-01", null), 0);
        UUID outsider = student(t, "Sem Modalidade", "1990-01-01", null);
        var admin = manager(t, Role.ADMINISTRATOR, t.unitId());
        var r = change(admin, a.otherClass(), a.student(), outsider);
        assertThat(r.getStatus()).isEqualTo(400);
        assertThat(body(r).get("fields").get(0).get("field").asText()).isEqualTo("studentIds[1]");
        assertThat(body(r).get("fields").get(0).get("message").asText()).startsWith("Sem Modalidade:");
    }

    @Test
    @DisplayName("RN-MAT-23: fora da faixa sem confirmação dá 409 com todos os pendentes e ninguém troca; com a confirmação troca todos e audita")
    void ageRange() throws Exception {
        Tenant t = tenant();
        Setup a = setup(t, student(t, "Aluno Um", "1990-01-01", null), 0); // 36 anos em 16/12/2026
        Setup b = mate(t, a);
        var admin = manager(t, Role.ADMINISTRATOR, t.unitId());
        UUID range = UUID.randomUUID();
        adminJdbc().update("insert into age_range (id, organization_id, name, name_key, min_age, max_age) values (?, ?, 'Faixa do lote', 'faixa do lote', 4, 12)", range, t.orgId());
        adminJdbc().update("update training_class set age_range_id = ? where id = ?", range, a.otherClass());
        // Aluno Dois já treina na turma como outro horário: não precisa de confirmação (mate() o matricula assim).
        adminJdbc().update("delete from enrollment_modality_class where modality_row_id = ?", b.row());

        var r = change(admin, a.otherClass(), a.student(), b.student());
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(409);
        assertThat(body(r).get("code").asText()).isEqualTo("AGE_RANGE_NOT_CONFIRMED");
        assertThat(body(r).get("fields").findValuesAsText("field")).containsExactly("studentIds[0]", "studentIds[1]");
        assertThat(body(r).get("fields").get(0).get("message").asText()).isEqualTo("Aluno Um: Fora da faixa etária da turma: 36 anos, faixa 4 a 12");
        var partial = confirmedChange(admin, a.otherClass(), seen(a, 36) + "," + seen(b, 35), a.student(), b.student());
        assertThat(partial.getStatus()).as(partial.getContentAsString()).isEqualTo(409);
        assertThat(body(partial).get("fields").findValuesAsText("field")).containsExactly("studentIds[1]");
        assertThat(primary(a)).isEqualTo(a.klass());
        assertThat(primary(b)).isEqualTo(b.klass());
        assertThat(auditsOf("student.class_changed", a.student().toString())).isZero();

        var done = confirmedChange(admin, a.otherClass(), seen(a, 36) + "," + seen(b, 36), a.student(), b.student());
        assertThat(done.getStatus()).as(done.getContentAsString()).isEqualTo(200);
        assertThat(body(done).get("changed").asInt()).isEqualTo(2);
        assertThat(primary(a)).isEqualTo(a.otherClass());
        assertThat(primary(b)).isEqualTo(a.otherClass());
        assertThat(adminJdbc().queryForObject("select after_data -> 'ageRangeConfirmed' -> 0 ->> 'studentAge' from audit_log where action = 'student.class_changed' "
                + "and entity_id = ?", String.class, a.student().toString())).isEqualTo("36");
        assertThat(adminJdbc().queryForObject("select actor_id from audit_log where action = 'student.class_changed' and entity_id = ?", UUID.class,
                b.student().toString())).isEqualTo(admin.accountId());
    }

    @Test
    @DisplayName("RN-MAT-23: quem já treina na turma como outro horário passa a principal sem confirmar")
    void alreadyInTheClass() throws Exception {
        Tenant t = tenant();
        Setup a = setup(t, student(t, "Aluno Um", "1990-01-01", null), 0);
        var admin = manager(t, Role.ADMINISTRATOR, t.unitId());
        UUID range = UUID.randomUUID();
        adminJdbc().update("insert into age_range (id, organization_id, name, name_key, min_age, max_age) values (?, ?, 'Faixa do lote', 'faixa do lote', 4, 12)", range, t.orgId());
        adminJdbc().update("update training_class set age_range_id = ? where id = ?", range, a.otherClass());
        adminJdbc().update("insert into enrollment_modality_class (organization_id, modality_row_id, class_id) values (?, ?, ?)", t.orgId(), a.row(), a.otherClass());

        var r = change(admin, a.otherClass(), a.student());
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        assertThat(primary(a)).isEqualTo(a.otherClass());
    }

    @Test
    @DisplayName("CA8: Professor e turma de unidade fora do alcance 403; turma ou aluno de outra organização 404")
    void permissions() throws Exception {
        Tenant t = tenant(), other = tenant();
        Setup a = setup(t, student(t, "Aluno Um", "1990-01-01", null), 0);
        Setup theirs = setup(other, student(other, "Aluno Alheio", "1990-01-01", null), 0);
        var admin = manager(t, Role.ADMINISTRATOR, t.unitId());
        assertThat(change(manager(t, Role.TEACHER), a.otherClass(), a.student()).getStatus()).isEqualTo(403);
        assertThat(change(manager(t, Role.ADMINISTRATOR, secondUnit(t)), a.otherClass(), a.student()).getStatus()).isEqualTo(403);
        assertThat(change(admin, theirs.otherClass(), a.student()).getStatus()).isEqualTo(404);
        assertThat(change(admin, a.otherClass(), a.student(), theirs.student()).getStatus()).isEqualTo(404);
        assertThat(primary(a)).isEqualTo(a.klass());
        assertThat(primary(theirs)).isEqualTo(theirs.klass());
    }
}
