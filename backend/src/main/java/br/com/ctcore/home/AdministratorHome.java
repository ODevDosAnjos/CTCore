package br.com.ctcore.home;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.billing.Charges;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.UnitScope;
import br.com.ctcore.trainingclass.TrainingClasses;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.Clock;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-INI-02: resumo do Início do Administrador (alunos ativos, dinheiro do mês e aulas de hoje nas unidades do vínculo). Só leitura, sem dados
 * próprios (RN-INI-01) e sem auditoria. As situações das cobranças são as de {@link Charges}, para os números baterem com a tela de Cobranças.
 */
@Service
public class AdministratorHome {
    public record Ref(UUID id, String name) {}

    public record Lesson(UUID id, String date, String startsAt, String endsAt, boolean cancelled, @JsonProperty("class") Ref trainingClass, String title,
            Ref unit, Ref modality, Ref teacher, int activeStudents, boolean hasGroup) {}

    public record View(long activeStudents, long receivedCents, long overdueCents, long overdueCount, List<Ref> units, List<Lesson> lessonsToday) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final UnitScope scope;
    private final TrainingClasses classes;
    private final Clock clock;

    public AdministratorHome(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, UnitScope scope, TrainingClasses classes, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.scope = scope;
        this.classes = classes;
        this.clock = clock;
    }

    public View read(AccountPrincipal who, UUID unitId) {
        // D1: só o Administrador (o Coordenador tem a rota dele).
        if (who == null || who.role() != Role.ADMINISTRATOR) throw new AccessDeniedException("Permission denied");
        List<UnitScope.Reachable> units = scope.reachable(who).units().stream().filter(u -> unitId == null || u.id().equals(unitId)).toList();
        if (unitId != null && units.isEmpty()) throw new ApiStatusException(ErrorCode.NOT_FOUND);
        List<Ref> refs = units.stream().map(u -> new Ref(u.id(), u.name())).toList();
        if (units.isEmpty()) return new View(0, 0, 0, 0, refs, List.of());
        Map<String, Object> params = new HashMap<>();
        params.put("org", who.organizationId());
        params.put("units", units.stream().map(UnitScope.Reachable::id).toList());
        params.put("now", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC));
        return transactions.execute(() -> {
            long students = jdbc.sql("select count(distinct student_id) from enrollment_modality where organization_id = :org and status = 'ACTIVE' "
                    + "and unit_id in (:units)").params(params).query(Long.class).single();
            long[] money = jdbc.sql("select coalesce(sum(p.amount_cents) filter (where " + Charges.PAID_MONTH + "), 0), "
                    + "coalesce(sum(c.amount_cents) filter (where " + Charges.SITUATION + " = 'OVERDUE'), 0), "
                    + "count(*) filter (where " + Charges.SITUATION + " = 'OVERDUE')" + Charges.FROM + "where c.organization_id = :org and c.unit_id in (:units)")
                    .params(params).query((rs, i) -> new long[] {rs.getLong(1), rs.getLong(2), rs.getLong(3)}).single();
            Map<UUID, Integer> activeByClass = new HashMap<>();
            List<Lesson> lessons = jdbc.sql("select l.id, l.lesson_date, l.starts_at, l.ends_at, l.cancelled, c.id, c.name, l.title, u.id, u.name, m.id, m.name, "
                    + "t.id, t.name, c.group_link is not null from lesson l join unit u on u.id = l.unit_id and u.organization_id = l.organization_id "
                    + "left join training_class c on c.id = l.class_id and c.organization_id = l.organization_id "
                    + "join modality m on m.id = coalesce(l.modality_id, c.modality_id) join teacher t on t.id = l.teacher_id and t.organization_id = l.organization_id "
                    + "where l.organization_id = :org and l.unit_id in (:units) and l.lesson_date = " + Charges.today("u")
                    + " order by l.starts_at, u.name, coalesce(c.name_key, l.title), l.id")
                    .params(params).query((rs, i) -> {
                        UUID classId = rs.getObject(6, UUID.class);
                        return new Lesson(rs.getObject(1, UUID.class), rs.getObject(2, java.time.LocalDate.class).toString(),
                                rs.getObject(3, LocalTime.class).toString(), rs.getObject(4, LocalTime.class).toString(), rs.getBoolean(5),
                                classId == null ? null : new Ref(classId, rs.getString(7)), rs.getString(8),
                                new Ref(rs.getObject(9, UUID.class), rs.getString(10)), new Ref(rs.getObject(11, UUID.class), rs.getString(12)),
                                new Ref(rs.getObject(13, UUID.class), rs.getString(14)),
                                classId == null ? 0 : activeByClass.computeIfAbsent(classId, classes::activeStudentsOf), rs.getBoolean(15));
                    }).list();
            return new View(students, money[0], money[1], money[2], refs, lessons);
        });
    }
}
