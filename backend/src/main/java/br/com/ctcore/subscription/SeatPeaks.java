package br.com.ctcore.subscription;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RN-ASS-21 e 22: vagas de Administrador hoje, em unidade ativa (a vista {@code admin_seat}) e o pico do ciclo, que sai do {@code admin_seat_log}. O gatilho do banco grava uma linha
 * por mudança de total, no fim da transação; trocar a pessoa de uma unidade na mesma transação não passa o pico (RN-ASS-23). Chamar dentro da organização.
 */
@Service
public class SeatPeaks {
    private final JdbcClient jdbc;

    public SeatPeaks(@Lazy JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public int current(UUID org) {
        return jdbc.sql("select count(*) from admin_seat where organization_id = :o").param("o", org).query(Integer.class).single();
    }

    /** Uma vaga: o Administrador ativo numa unidade; sem nome, aparece o e-mail. */
    public record Seat(UUID unitId, String unitName, String adminName) {}

    /** RF-ASS-01: as vagas de hoje, uma linha por (unidade, Administrador), por unidade e nome. */
    public List<Seat> list(UUID org) {
        return jdbc.sql("select u.id, u.name, coalesce(nullif(btrim(a.name), ''), a.email) as who from admin_seat s "
                + "join unit u on u.id = s.unit_id and u.organization_id = s.organization_id join account a on a.id = s.account_id "
                + "where s.organization_id = :o order by u.name, who, u.id").param("o", org)
                .query((rs, n) -> new Seat(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3))).list();
    }

    /** O maior total ativo em qualquer momento de [start, end): o total que já valia no início e cada mudança dentro do ciclo. */
    public int peak(UUID org, LocalDate start, LocalDate end) {
        Instant from = start.atStartOfDay(Subscriptions.ZONE).toInstant();
        Instant to = end.atStartOfDay(Subscriptions.ZONE).toInstant();
        int atStart = jdbc.sql("select seats from admin_seat_log where organization_id = :o and occurred_at < :from order by occurred_at desc, id desc limit 1")
                .param("o", org).param("from", java.sql.Timestamp.from(from)).query(Integer.class).optional().orElse(0);
        int inside = jdbc.sql("select coalesce(max(seats), 0) from admin_seat_log where organization_id = :o and occurred_at >= :from and occurred_at < :to")
                .param("o", org).param("from", java.sql.Timestamp.from(from)).param("to", java.sql.Timestamp.from(to)).query(Integer.class).single();
        return Math.max(atStart, inside);
    }
}
