package br.com.ctcore.home;

import br.com.ctcore.agenda.Agenda;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.billing.Charges;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.UnitScope;
import br.com.ctcore.payment.ReceivedMoney;
import br.com.ctcore.trainingclass.TrainingClasses;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-INI-02: resumo do Início do Administrador (o que pede ação, recebido e vencendo hoje e as aulas de hoje nas unidades do vínculo). Só leitura, sem
 * dados próprios (RN-INI-01) e sem auditoria. Os agregados são os de {@link CoordinatorHome} e as situações as de {@link Charges}, para os números
 * baterem com as telas de destino.
 */
@Service
public class AdministratorHome {
    public record Ref(UUID id, String name) {}

    public record Lesson(UUID id, String date, String startsAt, String endsAt, boolean cancelled, Agenda.Status status,
            @JsonProperty("class") Ref trainingClass, String title, Ref unit, Ref modality, Ref teacher, int activeStudents) {}

    public record UnitPendings(UUID id, String name, long overdueCount, long pendingProofs, long blockingSoonCount, long openRequests,
            long termPendingCount, long incompleteCount, long emailProblemCount, long classesWithoutHeadCount) {}

    /** {@code receivedTodayCents} já desconta {@code refundedTodayCents}, o devolvido hoje (issue 1265). */
    public record View(long receivedTodayCents, long refundedTodayCents, long receivedTodayCount, long dueTodayCents, long dueTodayCount, long termPendingCount,
            long incompleteCount, long emailProblemCount, List<UnitPendings> units, List<Lesson> lessonsToday) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final UnitScope scope;
    private final TrainingClasses classes;
    private final CoordinatorHome aggregates;
    private final ReceivedMoney money;
    private final Clock clock;

    public AdministratorHome(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, UnitScope scope, TrainingClasses classes,
            CoordinatorHome aggregates, ReceivedMoney money, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.scope = scope;
        this.classes = classes;
        this.aggregates = aggregates;
        this.money = money;
        this.clock = clock;
    }

    public View read(AccountPrincipal who, UUID unitId) {
        // D1: só o Administrador (o Coordenador tem a rota dele).
        if (who == null || who.role() != Role.ADMINISTRATOR) throw new AccessDeniedException("Permission denied");
        List<UnitScope.Reachable> units = scope.reachable(who).units().stream().filter(u -> unitId == null || u.id().equals(unitId)).toList();
        if (unitId != null && units.isEmpty()) throw new ApiStatusException(ErrorCode.NOT_FOUND);
        if (units.isEmpty()) return new View(0, 0, 0, 0, 0, 0, 0, 0, List.of(), List.of());
        CoordinatorHome.PerUnit per = aggregates.perUnit(who, units);
        List<UnitPendings> pendings = per.units().stream().map(u -> new UnitPendings(u.id(), u.name(), u.overdueCount(),
                u.pendingProofs(), u.blockingSoonCount(), u.openRequests(), u.termPendingCount(), u.incompleteCount(), u.emailProblemCount(),
                u.classesWithoutHeadCount())).toList();
        // O aluno de duas unidades conta uma vez no total, como na lista.
        long[] seals = per.seals();
        Instant now = clock.instant();
        Map<String, Object> params = new HashMap<>();
        params.put("org", who.organizationId());
        List<UUID> ids = units.stream().map(UnitScope.Reachable::id).toList();
        params.put("units", ids);
        params.put("now", OffsetDateTime.ofInstant(now, ZoneOffset.UTC));
        return transactions.execute(() -> {
            Collection<ReceivedMoney.Sum> received = money.perUnit(who.organizationId(), ids, ReceivedMoney.Window.TODAY, now).values();
            long[] due = sumAndCount("select coalesce(sum(c.amount_cents), 0), count(*)" + Charges.FROM + "where c.organization_id = :org "
                    + "and c.unit_id in (:units) and c.type = 'MONTHLY' and " + Charges.SITUATION + " = 'DUE_TODAY'", params);
            Map<UUID, Integer> activeByClass = new HashMap<>();
            List<Lesson> lessons = jdbc.sql("select l.id, l.lesson_date, l.starts_at, l.ends_at, l.cancelled, c.id, c.name, l.title, u.id, u.name, m.id, m.name, "
                    + "t.id, t.name, u.timezone from lesson l join unit u on u.id = l.unit_id and u.organization_id = l.organization_id "
                    + "left join training_class c on c.id = l.class_id and c.organization_id = l.organization_id "
                    + "join modality m on m.id = coalesce(l.modality_id, c.modality_id) left join teacher t on t.id = l.teacher_id and t.organization_id = l.organization_id "
                    + "where l.organization_id = :org and l.unit_id in (:units) and l.lesson_date = " + Charges.today("u")
                    + " order by l.starts_at, u.name, coalesce(c.name_key, l.title), l.id")
                    .params(params).query((rs, i) -> {
                        UUID classId = rs.getObject(6, UUID.class);
                        LocalDate day = rs.getObject(2, LocalDate.class);
                        LocalTime from = rs.getObject(3, LocalTime.class), to = rs.getObject(4, LocalTime.class);
                        boolean cancelled = rs.getBoolean(5);
                        // RN-AGE-03, na hora local da unidade.
                        Agenda.Status status = Agenda.status(cancelled, day.atTime(from), day.atTime(to), LocalDateTime.ofInstant(now, ZoneId.of(rs.getString(15))));
                        return new Lesson(rs.getObject(1, UUID.class), day.toString(), from.toString(), to.toString(), cancelled, status,
                                classId == null ? null : new Ref(classId, rs.getString(7)), rs.getString(8),
                                new Ref(rs.getObject(9, UUID.class), rs.getString(10)), new Ref(rs.getObject(11, UUID.class), rs.getString(12)),
                                rs.getObject(13) == null ? null : new Ref(rs.getObject(13, UUID.class), rs.getString(14)),
                                classId == null ? 0 : activeByClass.computeIfAbsent(classId, classes::activeStudentsOf));
                    }).list();
            return new View(received.stream().mapToLong(ReceivedMoney.Sum::netCents).sum(), received.stream().mapToLong(ReceivedMoney.Sum::refundedCents).sum(),
                    received.stream().mapToLong(ReceivedMoney.Sum::count).sum(), due[0], due[1], seals[0], seals[1], seals[2], pendings, lessons);
        });
    }

    private long[] sumAndCount(String sql, Map<String, Object> params) {
        return jdbc.sql(sql).params(params).query((rs, i) -> new long[] {rs.getLong(1), rs.getLong(2)}).single();
    }
}
