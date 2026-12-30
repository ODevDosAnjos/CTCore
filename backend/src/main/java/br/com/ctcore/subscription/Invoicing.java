package br.com.ctcore.subscription;

import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/** RN-ASS-20, 22, 24, 25: a fatura é a base mais as vagas do pico, menos o maior desconto; a composição fica gravada na fatura. */
@Service
public class Invoicing {
    static final int DUE_DAYS = 10;

    public record Composition(long baseCents, int seats, long seatUnitCents, long seatsCents, UUID discountId, long discountCents, long totalCents) {}

    public record Created(UUID id, long totalCents, boolean paid, LocalDate due) {}

    private final JdbcClient jdbc;
    private final Prices prices;
    private final Discounts discounts;
    private final Clock clock;

    public Invoicing(@Lazy JdbcClient jdbc, Prices prices, Discounts discounts, Clock clock) {
        this.jdbc = jdbc;
        this.prices = prices;
        this.discounts = discounts;
        this.clock = clock;
    }

    /** Só calcula (previsão); o preço é o vigente em {@code on}. Chamar dentro da organização. */
    public Composition compose(UUID org, int seats, LocalDate on) {
        Prices.Price price = prices.at(on);
        long seatsCents = seats * price.seatCents();
        long subtotal = price.baseCents() + seatsCents;
        Discounts.Chosen d = discounts.best(org, subtotal);
        long off = d == null ? 0 : d.cents();
        return new Composition(price.baseCents(), seats, price.seatCents(), seatsCents, d == null ? null : d.id(), off, subtotal - off);
    }

    /**
     * Cria a fatura do ciclo e gasta o ciclo do desconto aplicado. Total zero (cupom de 100%) nasce paga (D9); quem chama conclui o pagamento.
     * Vence 10 dias depois do maior entre o início do ciclo e o dia da geração (D2).
     */
    public Created create(UUID org, LocalDate cycleStart, LocalDate cycleEnd, LocalDate today, int seats) {
        Composition c = compose(org, seats, today);
        LocalDate due = (cycleStart.isAfter(today) ? cycleStart : today).plusDays(DUE_DAYS);
        boolean free = c.totalCents() == 0;
        UUID id = jdbc.sql("insert into subscription_invoice (organization_id, cycle_start, cycle_end, due_date, base_cents, seats, seat_unit_cents, seats_cents, "
                + "discount_id, discount_cents, total_cents, status, paid_at) values (:o, :s, :e, :due, :b, :n, :u, :sc, :d, :dc, :t, :st, :paid) returning id")
                .param("o", org).param("s", cycleStart).param("e", cycleEnd).param("due", due).param("b", c.baseCents()).param("n", c.seats())
                .param("u", c.seatUnitCents()).param("sc", c.seatsCents()).param("d", c.discountId(), java.sql.Types.OTHER).param("dc", c.discountCents())
                .param("t", c.totalCents()).param("st", free ? "PAID" : "OPEN").param("paid", free ? OffsetDateTime.now(clock) : null).query(UUID.class).single();
        if (c.discountId() != null) discounts.spend(org, c.discountId());
        return new Created(id, c.totalCents(), free, due);
    }
}
