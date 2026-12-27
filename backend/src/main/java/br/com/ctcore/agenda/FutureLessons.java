package br.com.ctcore.agenda;

import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Issue 1182: o que acontece com as aulas que ainda não começaram (relógio da unidade da aula) quando a turma ou o professor dela muda. A passada
 * e a em andamento nunca são tocadas. Tudo roda na transação de quem chama, que grava a contagem na própria auditoria.
 *
 * <p>Ordem única das travas: organização, turma, aula. Toda gravação pede a organização no fim (chave estrangeira da auditoria) e inativar um
 * professor a trava inteira no começo; quem grava turma ou aula a pede antes, com {@code key share}, que não faz esperar quem também só pede isso.
 */
@Component
public class FutureLessons {
    private static final String AHEAD = "u.organization_id = l.organization_id and u.id = l.unit_id "
            + "and (l.lesson_date + l.starts_at) > (cast(:now as timestamptz) at time zone u.timezone)";

    private final JdbcClient jdbc;
    private final HolidayDays holidays;
    private final Clock clock;

    public FutureLessons(@Lazy JdbcClient jdbc, HolidayDays holidays, Clock clock) {
        this.jdbc = jdbc;
        this.holidays = holidays;
        this.clock = clock;
    }

    /** Primeira trava de quem grava turma ou aula: espera a inativação de um professor que esteja em curso. */
    public void lock(UUID org) {
        jdbc.sql("select id from organization where id = :org for key share").param("org", org).query(UUID.class).optional();
    }

    /** As turmas ativas da unidade (ou só {@code classId}): espera a edição da turma que esteja em curso. */
    void lockClasses(UUID org, UUID unitId, UUID classId) {
        lock(org);
        jdbc.sql("select id from training_class where organization_id = :org and unit_id = :unit and status = 'ACTIVE' "
                + "and (cast(:class as uuid) is null or id = :class) order by id for key share")
                .param("org", org).param("unit", unitId).param("class", classId).query(UUID.class).list();
    }

    /** A turma da aula; o Evento do tipo Aula não tem turma e só espera a organização. */
    void lockLesson(UUID org, UUID lessonId) {
        lock(org);
        jdbc.sql("select c.id from training_class c join lesson l on l.organization_id = c.organization_id and l.class_id = c.id "
                + "where l.organization_id = :org and l.id = :id for key share of c").param("org", org).param("id", lessonId).query(UUID.class).optional();
    }

    /**
     * RN-AGE-02: a turma trocou de titular. Passa a ele o que não tem substituto; data, horário e cancelamento ficam. A aula em que ele já era o
     * substituto deixa de ser substituição.
     */
    public int headChanged(UUID org, UUID classId, UUID headId) {
        return jdbc.sql("update lesson l set teacher_id = :head, substitute = false from unit u where l.organization_id = :org and l.class_id = :class and " + AHEAD
                + " and (l.teacher_id is null or l.substitute = (l.teacher_id = :head))")
                .param("head", headId).param("org", org).param("class", classId).param("now", now()).update();
    }

    /**
     * RN-PRO-05: o professor foi inativado. A aula fica sem professor até alguém escolher; a substituição continua substituição. Quem ganhou novo
     * titular já passou por {@link #headChanged}: aqui sobram as turmas sem titular, as substituições e os Eventos do tipo Aula.
     */
    public int teacherLeft(UUID org, UUID teacherId) {
        return jdbc.sql("update lesson l set teacher_id = null from unit u where l.organization_id = :org and l.teacher_id = :teacher and " + AHEAD)
                .param("org", org).param("teacher", teacherId).param("now", now()).update();
    }

    /** RN-TUR-03: a turma foi desativada. Sai tudo o que não começou, e a turma sai do aviso de feriado ainda não enviado. */
    public int classDeactivated(UUID org, UUID unitId, UUID classId) {
        int removed = jdbc.sql("delete from lesson l using unit u where l.organization_id = :org and l.class_id = :class and " + AHEAD)
                .param("org", org).param("class", classId).param("now", now()).update();
        ZoneId zone = ZoneId.of(jdbc.sql("select timezone from unit where organization_id = :org and id = :unit").param("org", org).param("unit", unitId)
                .query(String.class).single());
        LocalDate today = LocalDate.ofInstant(clock.instant(), zone);
        holidays.refreshPending(org, unitId, today, today.plusDays(LessonGenerator.DAYS - 1), clock.instant());
        return removed;
    }

    private OffsetDateTime now() {
        return OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
    }
}
