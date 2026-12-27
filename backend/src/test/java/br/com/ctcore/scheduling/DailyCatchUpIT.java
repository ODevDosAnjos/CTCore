package br.com.ctcore.scheduling;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.db.PostgresIT;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import net.javacrumbs.shedlock.core.LockProvider;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/** #890: rodada das tarefas diárias na partida, com relógio fixo e tarefas de teste. */
@org.springframework.test.annotation.DirtiesContext // #590: fecha o contexto, senão as tarefas seguem rodando nos ITs seguintes
@org.springframework.boot.test.context.SpringBootTest(properties = "ctcore.scheduler.enabled=true")
class DailyCatchUpIT extends PostgresIT {

    static final Clock DAY1 = Clock.fixed(Instant.parse("2026-03-10T12:00:00Z"), ZoneOffset.UTC);
    static final Clock DAY2 = Clock.fixed(Instant.parse("2026-03-11T12:00:00Z"), ZoneOffset.UTC);
    static final java.time.ZoneId SP = java.time.ZoneId.of("America/Sao_Paulo");

    @Autowired LockProvider lockProvider;
    @Autowired JdbcClient jdbc;
    @Autowired org.springframework.context.ApplicationContext context;

    @BeforeEach
    void clean() {
        adminJdbc().execute("truncate table daily_task_run");
    }

    private DailyCatchUp catchUp(Clock clock, DailyCatchUp.Task... tasks) {
        return new DailyCatchUp(List.of(tasks), lockProvider, jdbc, clock);
    }

    @Test
    @DisplayName("CA1/CA2: roda uma vez por dia, registra a data no fuso da tarefa e roda de novo no dia seguinte")
    void runsOncePerDay() {
        var count = new AtomicInteger();
        var task = new DailyCatchUp.Task("it-catchup-a", SP, count::incrementAndGet);
        // 02:00 UTC ainda é o dia anterior em São Paulo.
        var early = Clock.fixed(Instant.parse("2026-03-11T02:00:00Z"), ZoneOffset.UTC);
        catchUp(early, task).run();
        catchUp(early, task).run();
        assertThat(count).hasValue(1);
        assertThat(adminJdbc().queryForObject("select run_date::text from daily_task_run where task_name = 'it-catchup-a'", String.class))
                .isEqualTo("2026-03-10");
        catchUp(DAY2, task).run();
        assertThat(count).hasValue(2);
    }

    @Test
    @DisplayName("CA3: duas execuções simultâneas com a tarefa em andamento executam a tarefa só uma vez")
    void lockedByTheScheduler() throws Exception {
        var count = new AtomicInteger();
        var started = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        var task = new DailyCatchUp.Task("it-catchup-b", ZoneOffset.UTC, () -> {
            count.incrementAndGet();
            started.countDown();
            try {
                release.await(10, TimeUnit.SECONDS);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        });
        var pool = Executors.newFixedThreadPool(2);
        try {
            var first = pool.submit(() -> catchUp(DAY1, task).run());
            assertThat(started.await(10, TimeUnit.SECONDS)).isTrue();
            pool.submit(() -> catchUp(DAY1, task).run()).get(10, TimeUnit.SECONDS);
            release.countDown();
            first.get(10, TimeUnit.SECONDS);
        } finally {
            release.countDown();
            pool.shutdownNow();
        }
        assertThat(count).hasValue(1);
    }

    @Test
    @DisplayName("CA4: tarefa que falha não impede as outras nem é registrada, e roda de novo na rodada seguinte")
    void failureIsIsolated() {
        var failing = new AtomicInteger();
        var ok = new AtomicInteger();
        var bad = new DailyCatchUp.Task("it-catchup-c", ZoneOffset.UTC, () -> {
            failing.incrementAndGet();
            throw new IllegalStateException("boom");
        });
        var good = new DailyCatchUp.Task("it-catchup-d", ZoneOffset.UTC, ok::incrementAndGet);
        catchUp(DAY1, bad, good).run();
        assertThat(ok).hasValue(1);
        assertThat(adminJdbc().queryForObject("select count(*) from daily_task_run where task_name = 'it-catchup-c'", Integer.class)).isZero();
        catchUp(DAY1, bad, good).run();
        assertThat(failing).hasValue(2);
        assertThat(ok).hasValue(1);
    }

    @Test
    @DisplayName("CA12: as rotinas de guarda estão na lista real, com o mesmo nome da trava de cada @SchedulerLock")
    @SuppressWarnings("unchecked")
    void retentionJobsAreRegistered() throws Exception {
        // montado com as tarefas reais, sem registrar outro bean (que rodaria as rotinas na partida)
        var real = context.getAutowireCapableBeanFactory().createBean(DailyCatchUp.class);
        var tasks = (List<DailyCatchUp.Task>) org.springframework.test.util.ReflectionTestUtils.getField(real, "tasks");
        assertThat(tasks).extracting(DailyCatchUp.Task::name).contains("audit-retention", "import-file-retention");
        assertThat(br.com.ctcore.audit.AuditRetentionJob.class.getMethod("run").getAnnotation(net.javacrumbs.shedlock.spring.annotation.SchedulerLock.class).name())
                .isEqualTo("audit-retention");
        assertThat(br.com.ctcore.storage.ImportFileRetentionJob.class.getMethod("run").getAnnotation(net.javacrumbs.shedlock.spring.annotation.SchedulerLock.class).name())
                .isEqualTo("import-file-retention");
    }

    @Test
    @DisplayName("#1196 CA18: toda tarefa de cron diário está na rodada da partida, com o nome da trava e o fuso iguais")
    @SuppressWarnings("unchecked")
    void everyDailyCronIsRegistered() {
        var real = context.getAutowireCapableBeanFactory().createBean(DailyCatchUp.class);
        var tasks = (List<DailyCatchUp.Task>) org.springframework.test.util.ReflectionTestUtils.getField(real, "tasks");
        var daily = new java.util.TreeSet<String>();
        for (String name : context.getBeanDefinitionNames()) {
            Class<?> type = context.getType(name, false);
            if (type == null || !type.getName().startsWith("br.com.ctcore.")) continue;
            for (var method : org.springframework.util.ClassUtils.getUserClass(type).getDeclaredMethods()) {
                var scheduled = method.getAnnotation(org.springframework.scheduling.annotation.Scheduled.class);
                if (scheduled == null || !scheduled.cron().matches("\\d+ \\d+ \\d+ \\* \\* \\*")) continue;
                daily.add(method.getAnnotation(net.javacrumbs.shedlock.spring.annotation.SchedulerLock.class).name() + " " + scheduled.zone());
            }
        }
        assertThat(daily).hasSizeGreaterThanOrEqualTo(13);
        assertThat(tasks).extracting(t -> t.name() + " " + t.zone()).containsExactlyInAnyOrderElementsOf(daily);
    }
}
