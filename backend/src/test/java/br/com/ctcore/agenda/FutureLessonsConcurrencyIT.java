package br.com.ctcore.agenda;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import br.com.ctcore.identity.Role;
import com.zaxxer.hikari.HikariDataSource;
import java.sql.Connection;
import java.time.Duration;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/**
 * Issue 1182 (CA14): a ordem das travas é organização, turma, aula. Uma terceira sessão segura uma linha e faz o primeiro fluxo parar no meio da
 * transação; o segundo só entra depois que o banco mostra o primeiro parado, e a linha só é solta com os dois na fila. Nada depende de tempo.
 */
class FutureLessonsConcurrencyIT extends FutureLessonsBase {
    private static final String LESSON = "select 1 from lesson where id = ? for update";

    @Autowired HikariDataSource pool;
    private final ExecutorService flows = Executors.newFixedThreadPool(2);

    @BeforeEach
    void twoConnections() {
        pool.getHikariConfigMXBean().setMaximumPoolSize(2); // nos testes o pool é de uma conexão, e um fluxo esperaria o outro fora do banco
    }

    @AfterEach
    void oneConnection() {
        flows.shutdownNow();
        pool.getHikariConfigMXBean().setMaximumPoolSize(1);
        pool.getHikariPoolMXBean().softEvictConnections();
    }

    private record Results<A, B>(A first, B second) {}

    private <A, B> Results<A, B> crossing(String held, UUID id, Callable<A> first, Callable<B> second) throws Exception {
        Future<A> a;
        Future<B> b;
        try (Connection other = adminJdbc().getDataSource().getConnection()) {
            other.setAutoCommit(false);
            try (var st = other.prepareStatement(held)) {
                st.setObject(1, id);
                st.execute();
            }
            try {
                a = flows.submit(first);
                queued(1, a);
                b = flows.submit(second);
                queued(2, b);
            } finally {
                other.rollback();
            }
        }
        return new Results<>(a.get(60, TimeUnit.SECONDS), b.get(60, TimeUnit.SECONDS));
    }

    /** {@code sessions} sessões da aplicação paradas numa trava do banco. */
    private static void queued(int sessions, Future<?> flow) throws Exception {
        await("fluxo parado na trava").atMost(Duration.ofSeconds(30)).pollInterval(Duration.ofMillis(20)).until(() -> flow.isDone()
                || adminJdbc().queryForObject("select count(*) from pg_stat_activity where usename = 'ctcore_app' and wait_event_type = 'Lock'", Integer.class) == sessions);
        if (flow.isDone()) throw new AssertionError("o fluxo terminou sem esperar a trava: " + flow.get());
    }

    @Test
    @DisplayName("CA14a: com a edição da turma aberta, o gerador espera e cria com o titular e o horário novos")
    void generatorWaitsForTheEdit() throws Exception {
        Setup s = setup(MONDAY, FRIDAY);
        UUID gate = lesson(s.t(), s.klass(), s.ana(), next(FRIDAY, 0), "19:00", "20:00", false, false);
        var coord = who(s.t(), Role.COORDINATOR);
        var r = crossing(LESSON, gate, () -> putClass(s.klass(), classBody(s, s.beto(), "20:00", "21:00", MONDAY, FRIDAY), coord).getStatus(), () -> generate(s.t()));
        assertThat(r.first()).isEqualTo(200);
        assertThat(ahead(s.klass(), "teacher_id = ? and starts_at = '20:00'", s.beto())).isEqualTo(16);
        assertThat(count("class_id = ?", s.klass())).isEqualTo(16);
    }

    @Test
    @DisplayName("CA14a (issue 1282): mudando só um dia com a edição aberta, o gerador espera e não duplica nem perde a aula do outro dia")
    void generatorWaitsForTheOneDayEdit() throws Exception {
        Setup s = setup(MONDAY, FRIDAY);
        UUID gate = lesson(s.t(), s.klass(), s.ana(), next(FRIDAY, 0), "19:00", "20:00", false, false);
        var coord = who(s.t(), Role.COORDINATOR);
        var r = crossing(LESSON, gate, () -> putClass(s.klass(), weekBody(s, s.beto(), "1 20:00-21:00", "5 19:00-20:00"), coord).getStatus(), () -> generate(s.t()));
        assertThat(r.first()).isEqualTo(200);
        assertThat(ahead(s.klass(), "teacher_id = ? and starts_at = '20:00' and extract(isodow from lesson_date) = 1", s.beto())).isEqualTo(8);
        assertThat(ahead(s.klass(), "teacher_id = ? and starts_at = '19:00' and extract(isodow from lesson_date) = 5", s.beto())).isEqualTo(8);
        assertThat(at(s.klass(), next(FRIDAY, 0))).isEqualTo(gate);
        assertThat(count("class_id = ?", s.klass())).isEqualTo(16);
    }

    @Test
    @DisplayName("CA14b: a segunda edição da turma compara com o que a primeira gravou")
    void secondEditSeesTheFirst() throws Exception {
        Setup s = generated(MONDAY, FRIDAY);
        var coord = who(s.t(), Role.COORDINATOR);
        var r = crossing(LESSON, at(s.klass(), next(FRIDAY, 0)), () -> newTime(s, "20:00", "21:00", coord, MONDAY, FRIDAY), () -> newTime(s, "19:00", "20:00", coord, MONDAY, FRIDAY));
        assertThat(r.first().get("scheduleChanged").asBoolean()).isTrue();
        assertThat(r.second().get("scheduleChanged").asBoolean()).isTrue();
        assertThat(ahead(s.klass(), "starts_at = '19:00'")).isEqualTo(16);
        assertThat(count("class_id = ?", s.klass())).isEqualTo(16);
    }

    @Test
    @DisplayName("CA14c: editar a turma enquanto o titular dela é inativado: os dois terminam")
    void editAndTeacherDeactivation() throws Exception {
        Setup s = generated(MONDAY, FRIDAY);
        var coord = who(s.t(), Role.COORDINATOR);
        var r = crossing("select 1 from training_class_schedule where class_id = ? for update", s.klass(),
                () -> putClass(s.klass(), classBody(s, s.ana(), "19:00", "20:00", MONDAY, FRIDAY), coord).getStatus(),
                () -> deactivateTeacher(s.ana(), Map.of("classId", s.klass(), "teacherId", s.beto()), coord).getStatus());
        assertThat(List.of(r.first(), r.second())).containsExactly(200, 200);
        assertThat(ahead(s.klass(), "teacher_id = ?", s.beto())).isEqualTo(16);
    }

    @Test
    @DisplayName("CA14d: editar uma aula enquanto o professor dela é inativado: os dois terminam, e nenhuma fica com ele")
    void lessonEditAndTeacherDeactivation() throws Exception {
        Setup s = generated(MONDAY, FRIDAY);
        var coord = who(s.t(), Role.COORDINATOR);
        LocalDate day = next(FRIDAY, 0);
        Map<String, Object> edit = Map.of("scope", "FOLLOWING", "date", day.toString(), "startsAt", "18:00", "endsAt", "19:00", "teacherId", s.ana());
        var r = crossing(LESSON, at(s.klass(), next(MONDAY, 0)),
                () -> send(MockMvcRequestBuilders.put("/api/v1/agenda/lessons/" + at(s.klass(), day)), edit, coord).getStatus(),
                () -> deactivateTeacher(s.ana(), null, coord).getStatus());
        assertThat(List.of(r.first(), r.second())).containsExactly(200, 200);
        assertThat(ahead(s.klass(), "teacher_id is null and starts_at = '18:00'")).isEqualTo(16);
    }

    @Test
    @DisplayName("CA14d: editar um Recesso enquanto o professor das aulas dele é inativado: os dois terminam")
    void recessEditAndTeacherDeactivation() throws Exception {
        Setup s = generated(MONDAY, FRIDAY);
        var coord = who(s.t(), Role.COORDINATOR);
        LocalDate day = next(FRIDAY, 1), other = next(MONDAY, 1);
        UUID recess = recess(s.t(), day, coord);
        var r = crossing("select 1 from no_class_day where id = ? for update", recess,
                () -> put(recess, body(other.toString(), other.toString(), "Recesso", s.t().unitId()), coord).getStatus(),
                () -> deactivateTeacher(s.ana(), null, coord).getStatus());
        assertThat(List.of(r.first(), r.second())).containsExactly(200, 200);
        assertThat(row(at(s.klass(), day))).isEqualTo("-|" + day + "|19:00|SCHEDULED|false");
        assertThat(row(at(s.klass(), other))).isEqualTo("-|" + other + "|19:00|CANCELLED|false");
    }

    @Test
    @DisplayName("CA14 (R6): Recesso criado durante a mudança de horário cancela a aula do horário novo")
    void recessDuringTheEdit() throws Exception {
        Setup s = generated(MONDAY, FRIDAY);
        var coord = who(s.t(), Role.COORDINATOR);
        LocalDate day = next(FRIDAY, 1);
        crossing(LESSON, at(s.klass(), day), () -> newTime(s, "20:00", "21:00", coord, MONDAY, FRIDAY), () -> recess(s.t(), day, coord));
        assertThat(row(at(s.klass(), day))).isEqualTo("Ana|" + day + "|20:00|CANCELLED|false");
        assertOnePerDay(s.klass());
    }

    @Test
    @DisplayName("CA14 (R2, R6): Evento do tipo Aula criado durante a inativação do professor é recusado")
    void eventDuringTeacherDeactivation() throws Exception {
        Setup s = generated(MONDAY, FRIDAY);
        var coord = who(s.t(), Role.COORDINATOR);
        Map<String, Object> event = Map.of("unitId", s.t().unitId(), "modalityId", s.judo(), "date", next(FRIDAY, 0).toString(), "startsAt", "10:00", "endsAt", "11:00",
                "teacherId", s.ana());
        var r = crossing(LESSON, at(s.klass(), next(FRIDAY, 0)), () -> deactivateTeacher(s.ana(), null, coord).getStatus(),
                () -> send(MockMvcRequestBuilders.post("/api/v1/agenda/lessons"), event, coord).getStatus());
        assertThat(List.of(r.first(), r.second())).containsExactly(200, 422);
        assertThat(count("organization_id = ? and class_id is null", s.t().orgId())).isZero();
    }
}
