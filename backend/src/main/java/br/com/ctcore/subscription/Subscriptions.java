package br.com.ctcore.subscription;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import br.com.ctcore.student.PortalFinance;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-ASS-01 e as situações de {@code 16-assinatura.md}: abre a assinatura da organização (RN-ASS-12, 25), lê a situação e recalcula a situação gravada
 * (D5). Organização sem linha em {@code subscription} não sofre restrição (D3).
 */
@Service
public class Subscriptions {
    static final ZoneId ZONE = ZoneId.of("America/Sao_Paulo");
    private static final Locale PT_BR = Locale.of("pt", "BR");
    static final AuditActor SYSTEM = new AuditActor(AuditActor.Type.SYSTEM, null, null);

    /** O que o servidor sabe da assinatura; {@code oldestOpenDue} é o vencimento da fatura em aberto mais antiga. */
    record Row(SubscriptionSituation status, LocalDate cycleStart, LocalDate cycleEnd, int anchorDay, boolean activated, LocalDate courtesyUntil, boolean cancelRequested,
            LocalDate canceledOn, LocalDate oldestOpenDue, boolean suspended) {
        SubscriptionSituation.Facts facts() {
            return new SubscriptionSituation.Facts(activated, cycleEnd, courtesyUntil, cancelRequested, canceledOn, oldestOpenDue, suspended);
        }
    }

    public record Transition(SubscriptionSituation from, SubscriptionSituation to) {
        public boolean changed() { return from != to; }
    }

    public record DiscountView(String kind, long value, Integer cyclesLeft) {}

    public record NextInvoice(long baseCents, int seats, long seatUnitCents, long seatsCents, long discountCents, long totalCents, LocalDate dueDate) {}

    /** Coordenador: tudo. Administrador: só {@code status} e {@code notice} (RN-ASS-09). */
    public record View(String status, String notice, LocalDate cycleStart, LocalDate cycleEnd, Integer seatsNow, Integer seatsPeak, DiscountView discount,
            NextInvoice nextInvoice, LocalDate courtesyUntil, LocalDate exportUntil, List<SeatPeaks.Seat> seatList, Integer exportDays, Billing billing) {}

    /** Dados de cobrança (RF-ASS-01): titular, documento só com dígitos e e-mail das faturas. */
    public record Billing(String holderName, String holderDocument, String billingEmail) {}

    public record InvoiceView(UUID id, LocalDate cycleStart, LocalDate cycleEnd, LocalDate dueDate, long baseCents, int seats, long seatUnitCents, long seatsCents,
            long discountCents, long totalCents, String status, OffsetDateTime paidAt, String paymentMethod, PortalFinance.Boleto boleto) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final Invoicing invoicing;
    private final Discounts discounts;
    private final SeatPeaks seats;
    private final AuditService audit;
    private final ApplicationEventPublisher events;
    private final SubscriptionNotices notices;
    private final Clock clock;

    public Subscriptions(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, Invoicing invoicing, Discounts discounts,
            SeatPeaks seats, AuditService audit, ApplicationEventPublisher events, SubscriptionNotices notices, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.invoicing = invoicing;
        this.discounts = discounts;
        this.seats = seats;
        this.audit = audit;
        this.events = events;
        this.notices = notices;
        this.clock = clock;
    }

    public static LocalDate today(Clock clock) {
        return LocalDate.now(clock.withZone(ZONE));
    }

    static String date(LocalDate day) {
        return day.format(DateTimeFormatter.ofPattern("dd/MM/yyyy"));
    }

    static String money(long cents) {
        return String.format(PT_BR, "R$ %,.2f", BigDecimal.valueOf(cents, 2));
    }

    /** Fim do ciclo seguinte: o mesmo dia do mês da âncora, ou o último dia do mês quando ele não existe (D2). */
    static LocalDate nextEnd(LocalDate from, int anchorDay) {
        YearMonth next = YearMonth.from(from).plusMonths(1);
        return next.atDay(Math.min(anchorDay, next.lengthOfMonth()));
    }

    /**
     * RN-ASS-12 e 25: a organização nova ganha a assinatura, aguardando pagamento, com a primeira fatura só da base (sem vagas) e o desconto do cupom, se houver.
     * Fatura de R$ 0 nasce paga e ativa a assinatura (D9). Devolve o id da primeira fatura. Idempotência: abrir duas vezes viola a chave primária.
     */
    public UUID open(UUID org, Discounts.Spec coupon) {
        return open(org, coupon, null);
    }

    /** {@code priceDay}: o dia do preço da primeira fatura (o dia da cobrança do cadastro, D4 da issue 148); nulo é hoje. */
    public UUID open(UUID org, Discounts.Spec coupon, LocalDate priceDay) {
        return Scope.run(transactions, org, () -> {
            LocalDate today = today(clock);
            LocalDate end = nextEnd(today, today.getDayOfMonth());
            jdbc.sql("insert into subscription (organization_id, status, cycle_start, cycle_end, cycle_anchor_day, status_changed_at) "
                    + "values (:o, 'AWAITING_PAYMENT', :s, :e, :a, :now)").param("o", org).param("s", today).param("e", end).param("a", today.getDayOfMonth())
                    .param("now", OffsetDateTime.now(clock)).update();
            audit.record(new AuditEntry(SYSTEM, "subscription.opened", "subscription", org.toString(), null, null,
                    Map.of("status", "AWAITING_PAYMENT", "cycleStart", today.toString(), "cycleEnd", end.toString()), null, null));
            if (coupon != null) discounts.insert(org, coupon, SYSTEM, "subscription.discount_granted");
            Invoicing.Created first = invoicing.create(org, today, end, priceDay == null ? today : priceDay, 0);
            if (first.paid()) invoicePaid(org, first.id(), "FREE", SYSTEM, null);
            return first.id();
        });
    }

    /** Cadastro (issue 148): quita a primeira fatura com a cobrança já aprovada, na data do pagamento (RN-PAG-10), e ativa a assinatura. */
    public void payFirstInvoice(UUID org, UUID invoiceId, String method, String chargeId, OffsetDateTime paidAt) {
        Scope.run(transactions, org, () -> {
            jdbc.sql("update subscription_invoice set status = 'PAID', paid_at = :paid, payment_method = :m, gateway_charge_id = :c where id = :i and organization_id = :o")
                    .param("paid", paidAt).param("m", method).param("c", chargeId).param("i", invoiceId).param("o", org).update();
            invoicePaid(org, invoiceId, method, SYSTEM, null);
            return null;
        });
    }

    /** Dentro da organização; nulo quando ela não tem assinatura (D3). {@code lock}: trava a linha para quem vai escrever. */
    Optional<Row> load(UUID org, boolean lock) {
        return jdbc.sql("select s.status, s.cycle_start, s.cycle_end, s.cycle_anchor_day, s.activated_at is not null, s.courtesy_until, s.cancel_requested_at is not null, "
                + "(s.canceled_at at time zone 'America/Sao_Paulo')::date, "
                + "(select min(i.due_date) from subscription_invoice i where i.organization_id = s.organization_id and i.status = 'OPEN'), s.suspended_at is not null "
                + "from subscription s where s.organization_id = :o" + (lock ? " for update of s" : "")).param("o", org)
                .query((rs, n) -> new Row(SubscriptionSituation.valueOf(rs.getString(1)), rs.getObject(2, LocalDate.class), rs.getObject(3, LocalDate.class), rs.getInt(4),
                        rs.getBoolean(5), rs.getObject(6, LocalDate.class), rs.getBoolean(7), rs.getObject(8, LocalDate.class), rs.getObject(9, LocalDate.class),
                        rs.getBoolean(10))).optional();
    }

    /** Recalcula a situação (função pura, D5) e grava, com auditoria, se mudou. Dentro da organização. */
    Transition refresh(UUID org, AuditActor actor, String ip) {
        Row row = load(org, true).orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
        LocalDate today = today(clock);
        SubscriptionSituation next = SubscriptionSituation.of(today, row.facts());
        if (next != row.status()) {
            jdbc.sql("update subscription set status = :s, status_changed_at = :now where organization_id = :o").param("s", next.name()).param("now", OffsetDateTime.now(clock))
                    .param("o", org).update();
            audit.record(new AuditEntry(actor, "subscription.status_changed", "subscription", org.toString(), null, Map.of("status", row.status().name()),
                    Map.of("status", next.name()), null, ip));
        }
        // RN-ASS-26: voltou do período sem acesso, já com o ciclo vencido e sem dívida. É o único ponto que decide se esse período é cobrado. Fica depois de gravar
        // a situação: a fatura de R$ 0 volta aqui e tem de encontrar a coluna já atualizada.
        if (row.status().blocksAll() && !next.blocksAll() && row.oldestOpenDue() == null && !today.isBefore(row.cycleEnd())) {
            openCycle(org, row, today, today.getDayOfMonth(), today);
        }
        return new Transition(row.status(), next);
    }

    /**
     * D2 da 127: abre o ciclo que começa em {@code start}, com o pico de vagas desde o início do ciclo anterior ({@code row}), e a fatura dele. Dentro da organização,
     * com a assinatura travada.
     */
    void openCycle(UUID org, Row row, LocalDate start, int anchorDay, LocalDate today) {
        LocalDate end = nextEnd(start, anchorDay);
        Invoicing.Created created = invoicing.create(org, start, end, today, seats.peak(org, row.cycleStart(), start));
        jdbc.sql("update subscription set cycle_start = :s, cycle_end = :e, cycle_anchor_day = :a where organization_id = :o").param("s", start).param("e", end)
                .param("a", anchorDay).param("o", org).update();
        audit.record(new AuditEntry(SYSTEM, "subscription.invoice_generated", "subscription_invoice", created.id().toString(), null, null,
                Map.of("cycleStart", start.toString(), "cycleEnd", end.toString(), "totalCents", created.totalCents()), null, null));
        if (created.paid()) invoicePaid(org, created.id(), "FREE", SYSTEM, null);
        else notices.invoiceGenerated(org, created.totalCents(), created.due()); // RN-ASS-07: fatura de R$ 0 não avisa
    }

    /**
     * Fatura paga (cobrança aprovada ou total zero): audita, ativa a assinatura se era a primeira (evento {@link FirstInvoicePaid}, uma vez) e recalcula a
     * situação, o que devolve o acesso completo na hora (RN-ASS-08) e, para quem estava sem acesso, recomeça o ciclo (RN-ASS-26). Dentro da organização.
     */
    void invoicePaid(UUID org, UUID invoiceId, String method, AuditActor actor, String ip) {
        long total = jdbc.sql("select total_cents from subscription_invoice where id = :i and organization_id = :o").param("i", invoiceId).param("o", org)
                .query(Long.class).single();
        audit.record(new AuditEntry(actor, "subscription.invoice_paid", "subscription_invoice", invoiceId.toString(), null, Map.of("status", "OPEN"),
                Map.of("status", "PAID", "method", method, "totalCents", total), null, ip));
        int activated = jdbc.sql("update subscription set activated_at = :now where organization_id = :o and activated_at is null").param("now", OffsetDateTime.now(clock))
                .param("o", org).update();
        if (activated > 0) {
            UUID coupon = jdbc.sql("select d.coupon_id from subscription_invoice i join subscription_discount d on d.organization_id = i.organization_id and d.id = i.discount_id "
                    + "where i.id = :i and i.organization_id = :o and d.source = 'COUPON'").param("i", invoiceId).param("o", org).query(UUID.class).optional().orElse(null);
            events.publishEvent(new FirstInvoicePaid(org, invoiceId, coupon));
        }
        refresh(org, actor, ip);
    }

    /** RF-ASS-01 (RN-ASS-09): o Coordenador vê tudo; o Administrador, só a situação e o aviso. */
    public View view(AccountPrincipal who) {
        Access access = permissions.grant(who, Permission.SUBSCRIPTION, null);
        if (access == Access.NONE) throw new AccessDeniedException("Permission denied");
        UUID org = who.organizationId();
        return Scope.run(transactions, org, () -> {
            Row row = load(org, false).orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            String status = row.status().name();
            boolean notice = switch (row.status()) {
                case OVERDUE, READ_ONLY, SUSPENDED, CANCELED, CLOSED -> true;
                default -> false;
            };
            if (access != Access.FULL) return new View(status, notice ? status : null, null, null, null, null, null, null, null, null, null, null, null);
            // Com o ciclo já vencido, a próxima fatura nasce de hoje em diante (RN-ASS-26): a previsão nunca fica no passado.
            LocalDate today = today(clock);
            LocalDate from = row.cycleEnd().isBefore(today) ? today : row.cycleEnd();
            int peak = Math.max(seats.peak(org, row.cycleStart(), from), seats.current(org));
            Invoicing.Composition next = invoicing.compose(org, peak, from);
            DiscountView discount = next.discountId() == null ? null : jdbc.sql("select kind, value, case when cycles_total is null then null else cycles_total - cycles_used end "
                    + "from subscription_discount where id = :d and organization_id = :o").param("d", next.discountId()).param("o", org)
                    .query((rs, n) -> new DiscountView(rs.getString(1), rs.getLong(2), (Integer) rs.getObject(3))).single();
            LocalDate exportUntil = row.status() == SubscriptionSituation.CANCEL_SCHEDULED || row.status() == SubscriptionSituation.CANCELED
                    ? SubscriptionSituation.canceledOn(row.facts()).plusDays(SubscriptionSituation.EXPORT_DAYS) : null;
            return new View(status, notice ? status : null, row.cycleStart(), row.cycleEnd(), seats.current(org), peak, discount,
                    new NextInvoice(next.baseCents(), next.seats(), next.seatUnitCents(), next.seatsCents(), next.discountCents(), next.totalCents(),
                            from.plusDays(Invoicing.DUE_DAYS)), row.courtesyUntil(), exportUntil, seats.list(org), SubscriptionSituation.EXPORT_DAYS,
                    billing(org));
        });
    }

    Billing billing(UUID org) {
        return jdbc.sql("select holder_name, holder_document, billing_email from organization where id = :o").param("o", org)
                .query((rs, n) -> new Billing(rs.getString(1), rs.getString(2), rs.getString(3))).single();
    }

    /** RN-ASS-09: só o Coordenador vê as faturas. */
    public List<InvoiceView> invoices(AccountPrincipal who) {
        if (permissions.grant(who, Permission.SUBSCRIPTION, null) != Access.FULL) throw new AccessDeniedException("Permission denied");
        UUID org = who.organizationId();
        return Scope.run(transactions, org, () -> jdbc.sql("select i.id, i.cycle_start, i.cycle_end, i.due_date, i.base_cents, i.seats, i.seat_unit_cents, i.seats_cents, "
                + "i.discount_cents, i.total_cents, i.status, i.paid_at, i.payment_method, b.boleto_due_on, b.boleto_url from subscription_invoice i "
                // RN-PAG-07: a fatura com boleto gerado segue em aberto, com o vencimento e o endereço dele.
                + "left join lateral (select pp.boleto_due_on, pp.boleto_url from invoice_attempt a join provider_payment pp on pp.reference = a.id "
                + "and pp.organization_id = a.organization_id where a.organization_id = i.organization_id and a.invoice_id = i.id and i.status = 'OPEN' "
                + "and pp.status = 'PENDING' and pp.boleto_due_on >= :today order by pp.boleto_due_on desc, pp.provider_payment_id limit 1) b on true "
                + "where i.organization_id = :o order by i.cycle_start desc").param("o", org).param("today", today(clock))
                .query((rs, n) -> new InvoiceView(rs.getObject(1, UUID.class), rs.getObject(2, LocalDate.class), rs.getObject(3, LocalDate.class), rs.getObject(4, LocalDate.class),
                        rs.getLong(5), rs.getInt(6), rs.getLong(7), rs.getLong(8), rs.getLong(9), rs.getLong(10), rs.getString(11), rs.getObject(12, OffsetDateTime.class),
                        rs.getString(13), rs.getString(15) == null ? null : new PortalFinance.Boleto(rs.getObject(14, LocalDate.class), rs.getString(15)))).list());
    }
}
