package br.com.ctcore.trainingclass;

import br.com.ctcore.agenda.LessonGenerator;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.isolation.OrganizationContext;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * RN-AGE-02: ponto único chamado quando o conjunto de horários da turma muda. Refaz só as aulas futuras (ainda não iniciadas, no fuso da
 * unidade) dos dias da semana que entraram, saíram ou mudaram de hora, e que ninguém cancelou, alterou à mão nem passou a um substituto; a
 * cancelada por Recesso ou feriado é refeita já Cancelada. As demais, e as dos outros dias, ficam como estão (mesmo id), sem outra no mesmo dia.
 * Roda na transação da edição.
 */
@Component
public class ClassScheduleChange {
    private final JdbcClient jdbc;
    private final LessonGenerator generator;
    private final AuditService audit;
    private final Clock clock;

    public ClassScheduleChange(@Lazy JdbcClient jdbc, LessonGenerator generator, AuditService audit, Clock clock) {
        this.jdbc = jdbc;
        this.generator = generator;
        this.audit = audit;
        this.clock = clock;
    }

    public void changed(UUID classId, List<TrainingClasses.Slot> previous, List<TrainingClasses.Slot> next, AuditActor actor, String ip) {
        UUID org = OrganizationContext.organizationId();
        Instant now = clock.instant();
        var unit = jdbc.sql("select u.id, u.timezone from training_class c join unit u on u.id = c.unit_id and u.organization_id = c.organization_id "
                + "where c.id = :id and c.organization_id = :org").param("id", classId).param("org", org)
                .query((rs, n) -> Map.entry(rs.getObject(1, UUID.class), rs.getString(2))).single();
        LocalDateTime local = LocalDateTime.ofInstant(now, ZoneId.of(unit.getValue()));
        Set<Integer> days = Stream.concat(previous.stream().filter(s -> !next.contains(s)), next.stream().filter(s -> !previous.contains(s)))
                .map(TrainingClasses.Slot::weekday).collect(Collectors.toSet());
        int deleted = jdbc.sql("delete from lesson where organization_id = :org and class_id = :id and not manually_edited and not substitute "
                + "and (not cancelled or no_class_day_id is not null) and (lesson_date + starts_at) > :now "
                + "and extract(isodow from coalesce(original_date, lesson_date)) in (:days)")
                .param("org", org).param("id", classId).param("now", local).param("days", days).update();
        int created = generator.generateClass(org, classId, now);
        Map<String, Object> after = new LinkedHashMap<>();
        after.put("deleted", deleted);
        after.put("created", created);
        audit.record(new AuditEntry(actor, "lesson.regenerated", "training_class", classId.toString(), unit.getKey(), null, after, null, ip));
    }
}
