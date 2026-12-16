package br.com.ctcore.platform;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.PlatformStaff;
import br.com.ctcore.monitoring.OperationalMetrics;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-PNL-01, RN-PNL-01, RN-PNL-05: os números do Início do painel, de todas as organizações, só agregados e nomes de organização. Lê pelas funções
 * {@code platform_*} (V96), a única passagem entre organizações; o fuso do mês, do dia e das 48 horas é o de Brasília. Só leitura.
 */
@Service
public class PlatformOverview {
    static final ZoneId ZONE = ZoneId.of("America/Sao_Paulo");
    static final int FUNNEL_DAYS = 30;
    static final int ACCESS_DAYS = 7;
    static final int SEAT_SWAP_HOURS = 48;
    static final int SEAT_SWAP_MIN = 6;
    static final int NEW_ORGANIZATION_DAYS = 30;

    public record Revenue(long forecastCents, long previousForecastCents, Double variationPercent, int payingOrganizations, int signups, int cancellations) {}
    public record Step(String key, int count, double percent) {}
    public record Funnel(int periodDays, List<Step> steps) {}
    public record Usage(int activeOrganizations7d, int activeStudents, int paidChargesMonth) {}
    public record Health(double errorsPerHour, int emailQueue, int webhookFailuresToday, int openDivergences) {}
    /** kind: REFUND_REPEAT (month of the earlier refund), SEAT_SWAP (quantity), DIVERGENCE or WEBHOOK_FAILURE. */
    public record Alert(String kind, String organizationName, String month, Integer quantity, OffsetDateTime occurredAt) {}
    public record View(Revenue revenue, Funnel funnel, Usage usage, Health health, List<Alert> alerts) {}

    private final JdbcClient jdbc;
    private final Clock clock;
    private final PlatformStaff staff;
    private final OperationalMetrics metrics;

    public PlatformOverview(@Lazy JdbcClient jdbc, Clock clock, PlatformStaff staff, OperationalMetrics metrics) {
        this.jdbc = jdbc;
        this.clock = clock;
        this.staff = staff;
        this.metrics = metrics;
    }

    /** 403 for whoever is not active platform staff. */
    public View read(AccountPrincipal who) {
        if (who == null || staff.role(who.accountId()).isEmpty()) throw new AccessDeniedException("Permission denied");
        ZonedDateTime now = clock.instant().atZone(ZONE);
        LocalDate month = now.toLocalDate().withDayOfMonth(1);
        LocalDate prev = month.minusMonths(1);
        LocalDate next = month.plusMonths(1);
        OffsetDateTime funnelFrom = now.minusDays(FUNNEL_DAYS).toOffsetDateTime();
        OffsetDateTime dayFrom = now.toLocalDate().atStartOfDay(ZONE).toOffsetDateTime();

        Revenue revenue = jdbc.sql("select * from platform_revenue(:prev, :month, :next)").param("prev", prev).param("month", month).param("next", next)
                .query((rs, i) -> {
                    long forecast = rs.getLong(1);
                    long previous = rs.getLong(2);
                    Double variation = previous == 0 ? null : round((forecast - previous) * 100.0 / previous);
                    return new Revenue(forecast, previous, variation, rs.getInt(3), rs.getInt(4), rs.getInt(5));
                }).single();
        Funnel funnel = jdbc.sql("select * from platform_funnel(:from)").param("from", funnelFrom).query((rs, i) -> {
            int demo = rs.getInt(1);
            return new Funnel(FUNNEL_DAYS, List.of(new Step("DEMO_OPENED", demo, demo == 0 ? 0 : 100.0),
                    step("SIGNUP_CLICKED", rs.getInt(2), demo), step("SIGNUPS", rs.getInt(3), demo), step("PAID", rs.getInt(4), demo)));
        }).single();
        Usage usage = jdbc.sql("select * from platform_usage(:since, :from, :to)").param("since", now.minusDays(ACCESS_DAYS).toOffsetDateTime())
                .param("from", month.atStartOfDay(ZONE).toOffsetDateTime()).param("to", next.atStartOfDay(ZONE).toOffsetDateTime())
                .query((rs, i) -> new Usage(rs.getInt(1), rs.getInt(2), rs.getInt(3))).single();
        Health health = jdbc.sql("select * from platform_health(:from, :to)").param("from", dayFrom).param("to", dayFrom.plusDays(1))
                .query((rs, i) -> new Health(metrics.errorsPerHour(), rs.getInt(1), rs.getInt(2), rs.getInt(3))).single();
        List<Alert> alerts = jdbc.sql("select * from platform_alerts(:new, :seat, :min)").param("new", now.minusDays(NEW_ORGANIZATION_DAYS).toOffsetDateTime())
                .param("seat", now.minusHours(SEAT_SWAP_HOURS).toOffsetDateTime()).param("min", SEAT_SWAP_MIN)
                .query((rs, i) -> new Alert(rs.getString(1), rs.getString(2), rs.getObject(3, LocalDate.class) == null ? null : rs.getObject(3, LocalDate.class).toString().substring(0, 7),
                        rs.getObject(4, Integer.class), rs.getObject(5, OffsetDateTime.class))).list();
        return new View(revenue, funnel, usage, health, alerts);
    }

    private static Step step(String key, int count, int base) {
        return new Step(key, count, base == 0 ? 0 : round(count * 100.0 / base));
    }

    private static double round(double value) {
        return Math.round(value * 10.0) / 10.0;
    }
}
