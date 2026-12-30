package br.com.ctcore.subscription;

import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Codes;
import br.com.ctcore.identity.CriticalActionGuard;
import br.com.ctcore.identity.Role;
import br.com.ctcore.integration.PaymentCharge;
import br.com.ctcore.integration.PaymentGateway;
import br.com.ctcore.integration.PaymentMethod;
import br.com.ctcore.integration.PaymentStatus;
import br.com.ctcore.integration.simulated.SimulatedPaymentGateway;
import br.com.ctcore.payment.ProviderPayments;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.mail.EmailService;
import br.com.ctcore.notification.Notifications;
import br.com.ctcore.organization.OrganizationBase;
import br.com.ctcore.permission.Permissions;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.MessageSource;
import org.springframework.jdbc.core.simple.JdbcClient;

/** Apoio da issue 127: o grafo de serviços da assinatura com relógio móvel (dia 2026-06-15, meio-dia em Brasília) e eventos capturados. */
abstract class SubscriptionBase extends OrganizationBase {
    static class MutableClock extends Clock {
        Instant now = Instant.parse("2026-06-15T15:00:00Z");

        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return Clock.fixed(now, zone); }
        @Override public Instant instant() { return now; }

        void day(String date) { now = LocalDate.parse(date).atTime(15, 0).toInstant(ZoneOffset.UTC); }
    }

    @Autowired JdbcClient jdbc;
    @Autowired OrganizationTransactions tx;
    @Autowired Permissions permissions;
    @Autowired AuditService audit;
    @Autowired Notifications notifications;
    @Autowired PaymentGateway gateway;
    @Autowired CriticalActionGuard guard;
    @Autowired EmailService email;
    @Autowired MessageSource messages;

    final MutableClock clock = new MutableClock();
    /** O provedor no mesmo relógio móvel dos serviços montados aqui (o link vence por ele); as rotas HTTP usam o bean {@code gateway}. */
    final SimulatedPaymentGateway sim = new SimulatedPaymentGateway(clock);
    ProviderPayments provider;
    final List<Object> events = new ArrayList<>();
    Prices prices;
    Discounts discounts;
    Invoicing invoicing;
    Subscriptions subs;
    InvoicePayments pay;
    Cancellation cancel;
    Courtesies courtesies;
    SubscriptionRefunds refunds;
    SubscriptionNotices notices;
    SubscriptionDailyJob job;

    @BeforeEach
    void wire() {
        truncateCascade(adminJdbc(), "organization", "account", "admin_seat_log", "subscription_refund");
        adminJdbc().update("delete from subscription_price where effective_from > date '2000-01-01'");
        events.clear();
        clock.day("2026-06-15");
        prices = new Prices(jdbc, tx, notifications, audit, clock);
        discounts = new Discounts(jdbc, tx, audit, clock);
        invoicing = new Invoicing(jdbc, prices, discounts, clock);
        notices = new SubscriptionNotices(notifications, email, messages, jdbc);
        subs = new Subscriptions(jdbc, tx, permissions, invoicing, discounts, audit, events::add, notices, clock);
        provider = new ProviderPayments(jdbc, clock);
        pay = new InvoicePayments(jdbc, tx, permissions, subs, sim, provider, audit, clock);
        cancel = new Cancellation(jdbc, tx, permissions, guard, subs, audit, clock);
        courtesies = new Courtesies(jdbc, tx, subs, audit, clock);
        refunds = new SubscriptionRefunds(jdbc, tx, subs, audit, clock);
        job = new SubscriptionDailyJob(tx, jdbc, subs, pay, notices, clock);
    }

    /** Organização nova com a assinatura aberta hoje (primeira fatura de R$ 150,00). */
    Tenant opened() {
        Tenant t = tenant();
        subs.open(t.orgId(), null);
        return t;
    }

    /** Abre o link da fatura e paga na página simulada, sem aplicar; devolve o pagamento. */
    PaymentCharge onPage(AccountPrincipal who, UUID invoice, PaymentMethod method, PaymentStatus outcome) {
        var started = pay.pay(who, invoice, UUID.randomUUID().toString(), null);
        return sim.pay(started.checkoutUrl().substring(started.checkoutUrl().lastIndexOf('/') + 1), method, outcome);
    }

    /** Paga a fatura na página e aplica, como o aviso faria. */
    void paid(AccountPrincipal who, UUID invoice) {
        var p = onPage(who, invoice, PaymentMethod.CREDIT_CARD, PaymentStatus.APPROVED);
        pay.apply(who.organizationId(), UUID.fromString(p.reference()));
    }

    UUID invoice(Tenant t, int index) {
        return adminJdbc().queryForObject("select id from subscription_invoice where organization_id = ? order by cycle_start offset ? limit 1", UUID.class, t.orgId(), index);
    }

    String status(Tenant t) {
        return adminJdbc().queryForObject("select status from subscription where organization_id = ?", String.class, t.orgId());
    }

    int count(String sql, Object... args) {
        return adminJdbc().queryForObject(sql, Integer.class, args);
    }

    /** Coordenador com sessão, duas etapas e token de CANCEL_SUBSCRIPTION ("reauth-" + conta). */
    AccountPrincipal coordinator(Tenant t) {
        return member(t, Role.COORDINATOR);
    }

    AccountPrincipal member(Tenant t, Role role) {
        UUID account = UUID.randomUUID(), session = UUID.randomUUID(), link = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Pessoa Sintética', 'ACTIVE')", account, "sub-" + account + "@example.com");
        adminJdbc().update("insert into account_two_factor (account_id, secret_encrypted, enabled_at) values (?, 'x', now())", account);
        adminJdbc().update("insert into account_link (id, account_id, organization_id, role, status) values (?, ?, ?, ?, 'ACTIVE')", link, account, t.orgId(), role.name());
        if (role == Role.ADMINISTRATOR) adminJdbc().update("insert into account_link_unit (link_id, organization_id, unit_id) values (?, ?, ?)", link, t.orgId(), t.unitId());
        adminJdbc().update("insert into account_session (id, account_id, token_hash, active_link_id, expires_at) values (?, ?, ?, ?, now() + interval '1 hour')",
                session, account, Codes.hash("session-" + account), link);
        adminJdbc().update("insert into reauth_token (account_id, session_id, action, token_hash, expires_at) values (?, ?, 'CANCEL_SUBSCRIPTION', ?, now() + interval '5 minutes')",
                account, session, Codes.hash("reauth-" + account));
        return new AccountPrincipal(account, session, link, t.orgId(), role, role == Role.ADMINISTRATOR ? Set.of(t.unitId()) : Set.of());
    }

    static String reauth(AccountPrincipal who) {
        return "reauth-" + who.accountId();
    }

    /** O ciclo gravado: início, fim e dia. */
    String cycle(Tenant t) {
        return adminJdbc().queryForObject("select cycle_start || ' ' || cycle_end || ' ' || cycle_anchor_day from subscription where organization_id = ?", String.class, t.orgId());
    }

    int invoices(Tenant t) {
        return count("select count(*) from subscription_invoice where organization_id = ?", t.orgId());
    }

    /** Linha do registro de vagas antigo, que nada mais lê: serve para provar que ele não muda a fatura (issue 1266). */
    void seatsAt(Tenant t, int total, String at) {
        adminJdbc().update("insert into admin_seat_log (organization_id, seats, occurred_at) values (?, ?, ?::timestamptz)", t.orgId(), total, at);
    }

    void on(String day) {
        clock.day(day);
        job.runOnce();
    }

    /** Primeira fatura paga em 15/06 e a de 15/07, que vence em 25/07, em aberto; a tarefa roda por último em {@code until}. */
    Tenant owingSinceJuly(AccountPrincipal[] who, String until) {
        Tenant t = opened();
        who[0] = coordinator(t);
        paid(who[0], invoice(t, 0));
        on("2026-07-15");
        on(until);
        return t;
    }
}
