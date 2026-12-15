package br.com.ctcore.home;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.modality.Modalities;
import br.com.ctcore.organization.OrganizationBase;
import br.com.ctcore.student.EnrollmentFixtures;
import br.com.ctcore.student.Students;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/**
 * RF-INI-03: GET /home/teacher. O relógio fixo é 2026-10-16T01:30Z: na JVM (UTC) já é dia 16, na unidade (America/Sao_Paulo) ainda é 15/10 às 22h30;
 * "hoje" é 15/10 e "amanhã" 16/10.
 */
class TeacherHomeIT extends OrganizationBase {
    private static final Clock CLOCK = Clock.fixed(Instant.parse("2026-10-16T01:30:00Z"), ZoneOffset.UTC);
    private static final String TODAY = "2026-10-15", TOMORROW = "2026-10-16";

    @Autowired JdbcClient jdbc;
    @Autowired OrganizationTransactions transactions;
    @Autowired Students students;
    @Autowired ObjectMapper json;

    @BeforeEach
    @AfterEach
    void clean() {
        truncateCascade(adminJdbc(), "organization", "account");
    }

    private TeacherHome.View read(AccountPrincipal who) {
        var home = new TeacherHome(jdbc, transactions, students, CLOCK);
        try (var ignored = OrganizationContext.open(who)) {
            return home.read(who);
        }
    }

    private UUID account() {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", id, "home-" + id + "@example.com");
        return id;
    }

    private AccountPrincipal principal(Tenant t, UUID account) {
        return new AccountPrincipal(account, UUID.randomUUID(), UUID.randomUUID(), t.orgId(), Role.TEACHER, Set.of(t.unitId()));
    }

    private UUID teacher(Tenant t, String name, UUID account) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into teacher (id, organization_id, name, name_key, account_id) values (?, ?, ?, ?, ?)", id, t.orgId(), name,
                Modalities.normalize(name), account);
        adminJdbc().update("insert into teacher_unit (organization_id, teacher_id, unit_id) values (?, ?, ?)", t.orgId(), id, t.unitId());
        return id;
    }

    private UUID modality(Tenant t) {
        UUID id = adminJdbc().queryForObject("select id from modality order by name limit 1", UUID.class);
        adminJdbc().update("insert into organization_modality (organization_id, modality_id, active) values (?, ?, true) on conflict do nothing", t.orgId(), id);
        adminJdbc().update("insert into unit_modality (organization_id, unit_id, modality_id, offered) values (?, ?, ?, true) on conflict do nothing", t.orgId(), t.unitId(), id);
        return id;
    }

    private UUID klass(Tenant t, String name, UUID modality, UUID head) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into training_class (id, organization_id, unit_id, name, name_key, modality_id, head_teacher_id, status) values (?, ?, ?, ?, ?, ?, ?, 'ACTIVE')",
                id, t.orgId(), t.unitId(), name, Modalities.normalize(name), modality, head);
        return id;
    }

    private UUID lesson(Tenant t, UUID klass, UUID teacher, String date, String from, boolean cancelled, boolean substitute) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into lesson (id, organization_id, unit_id, class_id, lesson_date, starts_at, ends_at, teacher_id, cancelled, cancel_reason, substitute) "
                + "values (?, ?, ?, ?, ?::date, ?::time, ?::time, ?, ?, ?, ?)", id, t.orgId(), t.unitId(), klass, date, from,
                java.time.LocalTime.parse(from).plusHours(1).toString(), teacher, cancelled, cancelled ? "Motivo" : null, substitute);
        return id;
    }

    private UUID adhoc(Tenant t, UUID modality, UUID teacher, String date, String from, String title) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into lesson (id, organization_id, unit_id, lesson_date, starts_at, ends_at, teacher_id, title, modality_id) "
                + "values (?, ?, ?, ?::date, ?::time, ?::time, ?, ?, ?)", id, t.orgId(), t.unitId(), date, from,
                java.time.LocalTime.parse(from).plusHours(1).toString(), teacher, title, modality);
        return id;
    }

    private UUID enroll(Tenant t, String name, String status, UUID modality, UUID klass, UUID other) {
        UUID s = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), name, "1990-01-01");
        EnrollmentFixtures.enroll(adminJdbc(), t.orgId(), s, t.unitId(), status, modality, klass, other, null);
        return s;
    }

    private static TeacherHome.Lesson at(TeacherHome.View v, UUID id) {
        return v.lessons().stream().filter(l -> l.id().equals(id)).findFirst().orElseThrow();
    }

    @Test
    @DisplayName("RF-INI-03: CA2, CA3: só as aulas dele de hoje e amanhã no dia da unidade, em ordem de horário; ontem, depois de amanhã e de outro professor ficam fora")
    void mine() {
        var t = tenant();
        UUID acc = account();
        UUID me = teacher(t, "Prof Eu", acc), other = teacher(t, "Prof Outro", null);
        UUID mod = modality(t);
        UUID x = klass(t, "Turma X", mod, me), y = klass(t, "Turma Y", mod, other), z = klass(t, "Turma Z", mod, other);
        adminJdbc().update("insert into training_class_assistant (organization_id, class_id, teacher_id) values (?, ?, ?)", t.orgId(), y, me);
        UUID xToday = lesson(t, x, me, TODAY, "19:30", false, false), xTomorrow = lesson(t, x, me, TOMORROW, "07:00", false, false);
        UUID yToday = lesson(t, y, other, TODAY, "18:00", false, false);
        UUID own = adhoc(t, mod, me, TODAY, "12:00", "Seminário");
        lesson(t, z, other, TODAY, "10:00", false, false);
        lesson(t, x, me, "2026-10-14", "19:30", false, false);
        lesson(t, x, me, "2026-10-17", "19:30", false, false);

        var v = read(principal(t, acc));
        assertThat(v.lessons()).extracting(TeacherHome.Lesson::id).containsExactly(own, yToday, xToday, xTomorrow);
        assertThat(v.lessons()).extracting(TeacherHome.Lesson::day).containsExactly("TODAY", "TODAY", "TODAY", "TOMORROW");
        assertThat(v.unitCount()).isEqualTo(1);
        var adhocLesson = at(v, own);
        assertThat(adhocLesson.trainingClass()).isNull();
        assertThat(adhocLesson.title()).isEqualTo("Seminário");
        assertThat(adhocLesson.activeStudents()).isZero();
        assertThat(adhocLesson.students()).isEmpty();
        assertThat(adhocLesson.canOpen()).isTrue();
        assertThat(at(v, yToday).canOpen()).isTrue();
    }

    @Test
    @DisplayName("RF-INI-03: CA4, CA5: alunos ativos distintos por nome com faixa e graus; cancelada sem lista; encerrado e outra turma ficam fora")
    void students() {
        var t = tenant();
        UUID acc = account();
        UUID me = teacher(t, "Prof Eu", acc);
        UUID mod = modality(t);
        UUID x = klass(t, "Turma X", mod, me), second = klass(t, "Turma X2", mod, me), elsewhere = klass(t, "Turma W", mod, me);
        UUID caio = enroll(t, "Caio", "ACTIVE", mod, x, second);
        enroll(t, "Ana", "ACTIVE", mod, x, null);
        enroll(t, "Bia", "ACTIVE", mod, second, x);
        enroll(t, "Gil", "ENDED", mod, x, null);
        enroll(t, "Edu", "ACTIVE", mod, elsewhere, null);
        UUID level = UUID.randomUUID();
        adminJdbc().update("insert into graduation_level (id, organization_id, modality_id, position, name, color, secondary_color, max_degree, kids) values (?, ?, ?, 0, 'Azul', '#112233', '#445566', 4, false)",
                level, t.orgId(), mod);
        adminJdbc().update("insert into student_graduation (id, organization_id, student_id, modality_id, level_id, degree, achieved_on, origin, has_proof, registered_by_account_id) "
                + "values (?, ?, ?, ?, ?, 2, now()::date, false, false, ?)", UUID.randomUUID(), t.orgId(), caio, mod, level, acc);
        UUID live = lesson(t, x, me, TODAY, "19:00", false, false), cancelled = lesson(t, x, me, TODAY, "20:30", true, false);

        var v = read(principal(t, acc));
        var l = at(v, live);
        assertThat(l.activeStudents()).isEqualTo(3);
        assertThat(l.students()).extracting(TeacherHome.Student::name).containsExactly("Ana", "Bia", "Caio");
        var caioRow = l.students().get(2);
        assertThat(caioRow.belt()).isEqualTo("Azul");
        assertThat(caioRow.beltColor()).isEqualTo("#112233");
        assertThat(caioRow.degree()).isEqualTo(2);
        adminJdbc().update("update student_graduation set corrected = true where student_id = ?", caio); // RN-GRA-12 (issue 108)
        assertThat(at(read(principal(t, acc)), live).students().get(2).belt()).isNull();
        assertThat(l.students().get(0).belt()).isNull();
        assertThat(l.students().get(0).degree()).isZero();
        var c = at(v, cancelled);
        assertThat(c.cancelled()).isTrue();
        assertThat(c.students()).isEmpty();
        assertThat(c.activeStudents()).isEqualTo(3);
    }

    @Test
    @DisplayName("RF-INI-03: CA6, CA7: substituição traz o titular em replaces; o substituto só abre a aula no dia dela")
    void substitution() {
        var t = tenant();
        UUID acc = account();
        UUID me = teacher(t, "Prof Eu", acc), head = teacher(t, "Prof Titular", null);
        UUID mod = modality(t);
        UUID x = klass(t, "Turma X", mod, head), mine = klass(t, "Turma M", mod, me);
        UUID subToday = lesson(t, x, me, TODAY, "09:00", false, true), subTomorrow = lesson(t, x, me, TOMORROW, "09:00", false, true);
        UUID own = lesson(t, mine, me, TOMORROW, "10:00", false, false);

        var v = read(principal(t, acc));
        assertThat(v.lessons()).hasSize(3);
        var today = at(v, subToday);
        assertThat(today.substitute()).isTrue();
        assertThat(today.replaces().name()).isEqualTo("Prof Titular");
        assertThat(today.canOpen()).isTrue();
        var tomorrow = at(v, subTomorrow);
        assertThat(tomorrow.substitute()).isTrue();
        assertThat(tomorrow.canOpen()).isFalse();
        var titular = at(v, own);
        assertThat(titular.substitute()).isFalse();
        assertThat(titular.replaces()).isNull();
        assertThat(titular.canOpen()).isTrue();
    }

    @Test
    @DisplayName("RF-INI-03: CA10: Professor sem cadastro recebe lista vazia; Coordenador, Administrador e aluno 403; sem sessão 401; sem auditoria")
    void profiles() throws Exception {
        var t = tenant();
        for (Role role : new Role[] {Role.COORDINATOR, Role.ADMINISTRATOR, Role.STUDENT, Role.GUARDIAN}) {
            assertThat(call(MockMvcRequestBuilders.get("/api/v1/home/teacher"), who(t, role)).getResponse().getStatus()).as(role.name()).isEqualTo(403);
        }
        assertThat(raw(MockMvcRequestBuilders.get("/api/v1/home/teacher"), null).getResponse().getStatus()).isEqualTo(401);
        UUID acc = account();
        var response = call(MockMvcRequestBuilders.get("/api/v1/home/teacher"), principal(t, acc)).getResponse();
        assertThat(response.getStatus()).isEqualTo(200);
        JsonNode body = json.readTree(response.getContentAsString());
        assertThat(body.get("lessons")).isEmpty();
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ?", Integer.class, t.orgId())).isZero();
    }

    @Test
    @DisplayName("RF-INI-03: CA10: nada de outro Professor nem de outra organização, pela rota e direto sob a sessão (RLS)")
    void isolation() throws Exception {
        var a = tenant();
        var b = tenant();
        UUID accA = account(), accA2 = account(), accB = account();
        UUID meA = teacher(a, "Prof A", accA), a2 = teacher(a, "Prof A2", accA2), meB = teacher(b, "Prof B", accB);
        UUID modA = modality(a), modB = modality(b);
        UUID mineA = adhoc(a, modA, meA, TODAY, "10:00", "Minha");
        adhoc(a, modA, a2, TODAY, "11:00", "Do colega");
        adhoc(b, modB, meB, TODAY, "12:00", "Alheia");

        var response = call(MockMvcRequestBuilders.get("/api/v1/home/teacher"), principal(a, accA)).getResponse();
        assertThat(response.getStatus()).isEqualTo(200);
        JsonNode body = json.readTree(response.getContentAsString());
        assertThat(body.fieldNames()).toIterable().containsExactlyInAnyOrder("lessons", "unitCount");
        // a rota usa o relógio real; o conteúdo do recorte é conferido com o relógio fixo
        var mine = read(principal(a, accA));
        assertThat(mine.lessons()).extracting(TeacherHome.Lesson::id).containsExactly(mineA);
        assertThat(json.writeValueAsString(mine)).doesNotContain(b.unitId().toString()).doesNotContain("Alheia").doesNotContain("Do colega");
        // a conta de A não tem professor em B
        assertThat(read(principal(b, accA)).lessons()).isEmpty();

        try (Connection app = DriverManager.getConnection(POSTGRES.getJdbcUrl(), "ctcore_app", "synthetic_runtime"); Statement sql = app.createStatement()) {
            app.setAutoCommit(false);
            sql.execute("select set_config('app.organization_id', '" + a.orgId() + "', true)");
            for (String table : new String[] {"lesson", "training_class", "teacher", "enrollment_modality", "student", "student_graduation"}) {
                try (var rows = sql.executeQuery("select count(*) from " + table + " where organization_id = '" + b.orgId() + "'")) {
                    assertThat(rows.next()).isTrue();
                    assertThat(rows.getInt(1)).as(table).isZero();
                }
            }
            app.rollback();
        }
    }
}
