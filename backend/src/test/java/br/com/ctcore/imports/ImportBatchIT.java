package br.com.ctcore.imports;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.student.EnrollmentFixtures;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.UUID;
import java.util.function.BiConsumer;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;

class ImportBatchIT extends ImportsBase {
    private static final ObjectMapper JSON = new ObjectMapper();

    /** Um lote de alunos (aluno, responsável, matrícula com professor, turma e plano de fora do lote, cobrança automática e faixa de origem). */
    record World(Tenant t, AccountPrincipal who, UUID batch, UUID student, UUID guardian, UUID row, UUID klass, UUID plan, UUID teacher, UUID charge, UUID grade,
            UUID level, UUID modality) {}

    private int count(String sql, Object... args) {
        return adminJdbc().queryForObject(sql, Integer.class, args);
    }

    private UUID batch(Tenant t, AccountPrincipal who, ImportType type, Object... items) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into import_batch (id, organization_id, unit_id, type, created_by_account_id, created_at, total_rows, imported_rows, error_rows) "
                + "values (?, ?, ?, ?, ?, now(), 3, 2, 1)", id, t.orgId(), t.unitId(), type.name(), who.accountId());
        for (int i = 0; i < items.length; i += 2) {
            adminJdbc().update("insert into import_batch_item (batch_id, organization_id, kind, record_id) values (?, ?, ?, ?)", id, t.orgId(), items[i], items[i + 1]);
        }
        return id;
    }

    private UUID student(Tenant t, String name) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into student (id, organization_id, registered_unit_id, name, name_key, birth_date, postal_code, street, number, district, city, state) "
                + "values (?, ?, ?, ?, ?, '1990-01-01', '20000000', 'Rua', '1', 'Centro', 'Rio', 'RJ')", id, t.orgId(), t.unitId(), name, name.toLowerCase());
        return id;
    }

    private UUID charge(Tenant t, UUID student, UUID row, String type, UUID account) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into charge (id, organization_id, unit_id, student_id, enrollment_modality_id, type, due_on, amount_cents, created_by_account_id) "
                + "values (?, ?, ?, ?, ?, 'ONE_OFF', '2026-03-10', 15000, ?)", id, t.orgId(), t.unitId(), student, row, account);
        adminJdbc().update("update charge set type = ?, period_start = case when ? = 'MONTHLY' then due_on end, period_end = case when ? = 'MONTHLY' then due_on + 1 end, "
                + "full_months = case when ? = 'MONTHLY' then 1 end where id = ?", type, type, type, type, id);
        return id;
    }

    private UUID graduation(World w, UUID student) {
        return graduation(w.t(), w.who(), student, w.modality(), w.level());
    }

    private UUID graduation(Tenant t, AccountPrincipal who, UUID student, UUID modality, UUID level) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into student_graduation (id, organization_id, student_id, modality_id, level_id, degree, origin, has_proof, registered_by_account_id) "
                + "values (?, ?, ?, ?, ?, 0, true, false, ?)", id, t.orgId(), student, modality, level, who.accountId());
        return id;
    }

    private World world() {
        var t = tenant();
        var who = member(t, Role.COORDINATOR);
        var db = adminJdbc();
        UUID student = student(t, "Aluno Importado");
        UUID guardian = UUID.randomUUID();
        db.update("insert into guardian (id, organization_id, account_id, name, cpf, phone) values (?, ?, ?, 'Responsável', '52998224725', '21999990000')", guardian,
                t.orgId(), member(t, Role.GUARDIAN).accountId());
        db.update("insert into student_guardian (organization_id, student_id, guardian_id) values (?, ?, ?)", t.orgId(), student, guardian);
        var enrolled = EnrollmentFixtures.enroll(db, t.orgId(), student, t.unitId(), "ACTIVE", 0, null);
        UUID modality = db.queryForObject("select modality_id from enrollment_modality where id = ?", UUID.class, enrolled.row());
        UUID teacher = db.queryForObject("select head_teacher_id from training_class where id = ?", UUID.class, enrolled.klass());
        UUID level = UUID.randomUUID();
        db.update("insert into graduation_level (id, organization_id, modality_id, position, name, color, max_degree, kids) values (?, ?, ?, 90, 'Faixa Teste', '#000000', 4, false)",
                level, t.orgId(), modality);
        UUID charge = charge(t, student, enrolled.row(), "MONTHLY", null);
        UUID grade = graduation(t, who, student, modality, level);
        UUID batch = batch(t, who, ImportType.STUDENTS, "STUDENT", student, "GUARDIAN", guardian, "GRADUATION", grade);
        return new World(t, who, batch, student, guardian, enrolled.row(), enrolled.klass(), enrolled.plan(), teacher, charge, grade, level, modality);
    }

    private JsonNode list(World w) throws Exception {
        var r = send(batches(w.t().unitId()), w.who());
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        return JSON.readTree(r.getContentAsString());
    }

    private JsonNode item(JsonNode page, UUID batch) {
        for (JsonNode i : page.path("items")) if (i.path("id").asText().equals(batch.toString())) return i;
        throw new AssertionError("lote não listado");
    }

    private void assertUndone(Tenant t, AccountPrincipal who, UUID batch) throws Exception {
        var r = send(undo(batch), who);
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(204);
        assertThat(count("select count(*) from import_batch where id = ? and undone_at is not null and undone_by_account_id = ?", batch, who.accountId())).isOne();
    }

    @Test
    @DisplayName("#1288: desfazer o lote leva junto o destinatário do aviso do portal do aluno apagado")
    void undoWithPortalNotice() throws Exception {
        var w = world();
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into portal_notice (id, organization_id, type, category, title, body, created_at) values (?, ?, 'CLASS_CLOSED', 'CLASS', 'T', 'B', now())",
                id, w.t().orgId());
        adminJdbc().update("insert into portal_notice_recipient (organization_id, notice_id, account_id, student_id) values (?, ?, ?, ?)", w.t().orgId(), id,
                w.who().accountId(), w.student());

        assertUndone(w.t(), w.who(), w.batch());

        assertThat(count("select count(*) from portal_notice_recipient where notice_id = ?", id)).isZero();
    }

    @Test
    @DisplayName("CA6, CA7, CA10: lista, desfaz por completo sem tocar no resto, audita e repetir dá 409")
    void undoStudents() throws Exception {
        var w = world();
        var t = w.t();
        UUID outsider = student(t, "Aluno de Fora");
        charge(t, outsider, null, "ONE_OFF", w.who().accountId());
        UUID older = batch(t, w.who(), ImportType.PLANS);
        adminJdbc().update("update import_batch set created_at = now() - interval '1 day' where id = ?", older);

        var page = list(w);
        assertThat(page.path("total").asInt()).isEqualTo(2);
        assertThat(page.path("items").get(0).path("id").asText()).isEqualTo(w.batch().toString());
        assertThat(item(page, w.batch()).path("undoable").asBoolean()).isTrue();
        assertThat(item(page, w.batch()).path("createdBy").asText()).isEqualTo("Pessoa Sintética");
        assertThat(page.path("latest")).hasSize(2);

        assertUndone(t, w.who(), w.batch());
        for (String table : List.of("enrollment", "enrollment_modality", "student_guardian", "guardian", "student_graduation")) {
            assertThat(count("select count(*) from " + table + " where organization_id = ?", t.orgId())).as(table).isZero();
        }
        assertThat(count("select count(*) from student where id = ?", w.student())).isZero();
        assertThat(count("select count(*) from charge where id = ?", w.charge())).isZero();
        assertThat(count("select count(*) from student where id = ?", outsider)).isOne();
        assertThat(count("select count(*) from charge where student_id = ?", outsider)).isOne();
        assertThat(count("select count(*) from training_class where id = ?", w.klass())).isOne();
        assertThat(count("select count(*) from plan where id = ?", w.plan())).isOne();
        assertThat(adminJdbc().queryForObject("select after_data::text from audit_log where organization_id = ? and action = 'import_batch.undone'", String.class, t.orgId()))
                .contains("STUDENTS").doesNotContain("Aluno");
        assertThat(item(list(w), w.batch()).path("undoable").asBoolean()).isFalse();
        assertThat(list(w).path("latest")).hasSize(1);
        assertThat(send(undo(w.batch()), w.who()).getStatus()).isEqualTo(409);
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'import_batch.undone'", t.orgId())).isOne();
    }

    private static Arguments movement(String name, String reason, BiConsumer<ImportBatchIT, World> act) {
        return Arguments.of(name, reason, act);
    }

    static Stream<Arguments> movements() {
        return Stream.of(
                movement("pagamento", "PAYMENT", (it, w) -> it.adminJdbc().update("insert into payment (id, organization_id, charge_id, student_id, unit_id, amount_cents, "
                        + "method, origin, paid_at) values (gen_random_uuid(), ?, ?, ?, ?, 15000, 'CASH', 'MANAGEMENT', now())", w.t().orgId(), w.charge(), w.student(),
                        w.t().unitId())),
                movement("edição", "EDITED", (it, w) -> it.adminJdbc().update("insert into audit_log (organization_id, actor_type, actor_id, action, entity_type, entity_id, "
                        + "occurred_at) values (?, 'ACCOUNT', ?, 'student.updated', 'student', ?, now() + interval '1 minute')", w.t().orgId(), w.who().accountId(),
                        w.student().toString())),
                movement("cobrança alterada", "EDITED", (it, w) -> it.adminJdbc().update("update charge set status = 'CANCELED' where id = ?", w.charge())),
                movement("graduação", "GRADUATION", (it, w) -> it.graduation(w, w.student())),
                movement("aceite", "ACCEPTANCE", (it, w) -> it.adminJdbc().update("insert into modality_confirmation (id, organization_id, enrollment_modality_id, student_id, "
                        + "account_id, plan_id, plan_value_cents, ip) values (gen_random_uuid(), ?, ?, ?, ?, ?, 15000, '127.0.0.1')", w.t().orgId(), w.row(), w.student(),
                        w.who().accountId(), w.plan())),
                movement("cobrança manual", "IN_USE", (it, w) -> it.charge(w.t(), w.student(), null, "ONE_OFF", w.who().accountId())),
                movement("responsável de outro aluno", "IN_USE", (it, w) -> it.adminJdbc().update("insert into student_guardian (organization_id, student_id, guardian_id) "
                        + "values (?, ?, ?)", w.t().orgId(), it.student(w.t(), "Irmão"), w.guardian())));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("movements")
    @DisplayName("CA8: lote com movimentação não é desfeito, nada é apagado e a lista diz o motivo")
    void blocked(String name, String reason, BiConsumer<ImportBatchIT, World> act) throws Exception {
        var w = world();
        act.accept(this, w);
        var row = item(list(w), w.batch());
        assertThat(row.path("undoable").asBoolean()).isFalse();
        assertThat(row.path("blockedReason").asText()).isEqualTo(reason);
        assertThat(send(undo(w.batch()), w.who()).getStatus()).isEqualTo(409);
        assertThat(count("select count(*) from student where id = ?", w.student())).isOne();
        assertThat(count("select count(*) from charge where id = ?", w.charge())).isOne();
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'import_batch.undone'", w.t().orgId())).isZero();
    }

    static Stream<Arguments> modalityMovements() {
        return Stream.of(
                movement("edição da modalidade", "EDITED", (it, w) -> it.adminJdbc().update("insert into audit_log (organization_id, actor_type, actor_id, action, "
                        + "entity_type, entity_id, after_data, occurred_at) values (?, 'ACCOUNT', ?, 'student.plan_changed', 'student', ?, "
                        + "jsonb_build_object('modalityRowId', ?::text), now() + interval '1 minute')", w.t().orgId(), w.who().accountId(), w.student().toString(),
                        w.row().toString())),
                movement("graduação na modalidade", "GRADUATION", (it, w) -> it.graduation(w, w.student())));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("modalityMovements")
    @DisplayName("CA8: lote só de modalidade, de aluno de fora do lote, também não é desfeito depois de movimentação")
    void blockedModalityOnly(String name, String reason, BiConsumer<ImportBatchIT, World> act) throws Exception {
        var w = world();
        UUID only = batch(w.t(), w.who(), ImportType.STUDENTS, "ENROLLMENT_MODALITY", w.row());
        assertThat(item(list(w), only).path("undoable").asBoolean()).isTrue();
        act.accept(this, w);
        assertThat(item(list(w), only).path("blockedReason").asText()).isEqualTo(reason);
        assertThat(send(undo(only), w.who()).getStatus()).isEqualTo(409);
        assertThat(count("select count(*) from enrollment_modality where id = ?", w.row())).isOne();
    }

    @Test
    @DisplayName("CA7: desfaz modalidade nova de aluno existente, dívidas antigas e graduações, sem apagar o aluno")
    void undoPartialKinds() throws Exception {
        var w = world();
        var t = w.t();
        UUID debt = charge(t, w.student(), w.row(), "ONE_OFF", w.who().accountId());
        assertUndone(t, w.who(), batch(t, w.who(), ImportType.OLD_DEBTS, "CHARGE", debt));
        assertThat(count("select count(*) from charge where id = ?", debt)).isZero();
        assertUndone(t, w.who(), batch(t, w.who(), ImportType.GRADUATIONS, "GRADUATION", w.grade()));
        assertThat(count("select count(*) from student_graduation where organization_id = ?", t.orgId())).isZero();
        assertUndone(t, w.who(), batch(t, w.who(), ImportType.STUDENTS, "ENROLLMENT_MODALITY", w.row()));
        assertThat(count("select count(*) from enrollment_modality where organization_id = ?", t.orgId())).isZero();
        assertThat(count("select count(*) from charge where organization_id = ?", t.orgId())).isZero();
        assertThat(count("select count(*) from student where id = ?", w.student())).isOne();
    }

    @Test
    @DisplayName("CA7, CA8: turmas, planos e professores só saem quando nada de fora os usa")
    void undoCatalog() throws Exception {
        var w = world();
        var t = w.t();
        UUID teachers = batch(t, w.who(), ImportType.TEACHERS, "TEACHER", w.teacher());
        UUID classes = batch(t, w.who(), ImportType.CLASSES, "TRAINING_CLASS", w.klass());
        UUID plans = batch(t, w.who(), ImportType.PLANS, "PLAN", w.plan());
        for (UUID id : List.of(teachers, classes, plans)) {
            assertThat(item(list(w), id).path("blockedReason").asText()).isEqualTo("IN_USE");
            assertThat(send(undo(id), w.who()).getStatus()).isEqualTo(409);
        }
        assertUndone(t, w.who(), w.batch());
        assertUndone(t, w.who(), plans);
        assertUndone(t, w.who(), classes);
        assertUndone(t, w.who(), teachers);
        for (String table : List.of("plan", "training_class", "teacher")) {
            assertThat(count("select count(*) from " + table + " where organization_id = ?", t.orgId())).as(table).isZero();
        }
    }

    @Test
    @DisplayName("CA1, CA2: sem sessão 401; Professor, Aluno, Responsável, outra unidade e outra organização não listam nem desfazem")
    void access() throws Exception {
        var w = world();
        var t = w.t();
        var other = tenant();
        assertThat(send(batches(t.unitId()), null).getStatus()).isEqualTo(401);
        assertThat(send(undo(w.batch()), null).getStatus()).isEqualTo(401);
        for (var who : List.of(member(t, Role.TEACHER), member(t, Role.STUDENT), member(t, Role.GUARDIAN))) {
            assertThat(send(batches(t.unitId()), who).getStatus()).isEqualTo(403);
            assertThat(send(undo(w.batch()), who).getStatus()).isEqualTo(403);
            assertThat(send(undo(UUID.randomUUID()), who).getStatus()).isEqualTo(403);
        }
        assertThat(send(batches(t.unitId()), otherUnitAdmin(t)).getStatus()).isEqualTo(403);
        assertThat(send(undo(w.batch()), otherUnitAdmin(t)).getStatus()).isEqualTo(403);
        var stranger = member(other, Role.COORDINATOR);
        assertThat(send(batches(t.unitId()), stranger).getStatus()).isEqualTo(403);
        assertThat(send(undo(w.batch()), stranger).getStatus()).isEqualTo(404);
        assertThat(send(batches(other.unitId()), stranger).getContentAsString()).contains("\"total\":0");
        assertThat(count("select count(*) from student where id = ?", w.student())).isOne();
    }
}
