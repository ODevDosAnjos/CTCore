package br.com.ctcore.subscription;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.integration.PaymentMethod;
import br.com.ctcore.integration.PaymentStatus;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Faturas, descontos, abertura, pagamento e preço (RN-ASS-06, 07, 08, 12, 20 a 25). */
class SubscriptionBillingIT extends SubscriptionBase {
    static final AuditActor PANEL = new AuditActor(AuditActor.Type.PLATFORM_OWNER, null, null);

    private Invoicing.Created create(Tenant t, String start, String end) {
        return Scope.run(tx, t.orgId(), () -> invoicing.create(t.orgId(), LocalDate.parse(start), LocalDate.parse(end), clock.instant().atZone(Subscriptions.ZONE).toLocalDate()));
    }

    private Object column(UUID invoice, String column) {
        return adminJdbc().queryForObject("select " + column + " from subscription_invoice where id = ?", Object.class, invoice);
    }

    @Test
    @DisplayName("CA20 e RN-ASS-12: a organização nova ganha só a própria assinatura, aguardando pagamento, com a primeira fatura de R$ 150,00, vencendo em 10 dias")
    void open() {
        var other = opened();
        var t = opened();
        assertThat(status(t)).isEqualTo("AWAITING_PAYMENT");
        UUID first = invoice(t, 0);
        assertThat(column(first, "total_cents")).isEqualTo(15000L);
        assertThat(column(first, "seats")).isEqualTo(0);
        assertThat(column(first, "seats_cents")).isEqualTo(0L);
        assertThat(column(first, "status")).isEqualTo("OPEN");
        assertThat(column(first, "due_date").toString()).isEqualTo("2026-06-25");
        assertThat(count("select count(*) from subscription_invoice where organization_id = ?", t.orgId())).isEqualTo(1);
        assertThat(count("select count(*) from subscription_discount where organization_id = ?", t.orgId())).isZero();
        assertThat(count("select count(*) from subscription where organization_id = ?", other.orgId())).isEqualTo(1);
        assertThat(events).isEmpty();
        assertThatThrownBy(() -> subs.open(t.orgId(), null)).isInstanceOf(RuntimeException.class);
    }

    @Test
    @DisplayName("Issue 1266 (RN-ASS-20): a fatura é um valor só; o registro de vagas antigo não muda nada e as colunas de vaga nascem em zero")
    void singlePrice() {
        var t = opened();
        seatsAt(t, 3, "2026-06-20T12:00:00Z");
        var made = create(t, "2026-07-15", "2026-08-15");
        assertThat(made.totalCents()).isEqualTo(15000L);
        assertThat(column(made.id(), "base_cents")).isEqualTo(15000L);
        assertThat(column(made.id(), "seats")).isEqualTo(0);
        assertThat(column(made.id(), "seat_unit_cents")).isEqualTo(0L);
        assertThat(column(made.id(), "seats_cents")).isEqualTo(0L);
        assertThat(column(made.id(), "discount_cents")).isEqualTo(0L);
        assertThat(column(made.id(), "due_date").toString()).isEqualTo("2026-07-25");
    }

    @Test
    @DisplayName("CA6 (RN-ASS-24): vale o desconto de maior abatimento e só ele gasta um ciclo; o fixo acima do valor zera a fatura, nunca negativa, e ela nasce paga")
    void bestDiscount() {
        var t = opened();
        UUID percent = discounts.grant(t.orgId(), new Discounts.Spec(Discounts.Kind.PERCENT, 10, 2, "PANEL", null), PANEL);
        UUID fixed = discounts.grant(t.orgId(), new Discounts.Spec(Discounts.Kind.FIXED, 4000, 2, "COUPON", UUID.randomUUID()), PANEL);
        var made = create(t, "2026-07-15", "2026-08-15");
        assertThat(made.totalCents()).isEqualTo(11000L);
        assertThat(column(made.id(), "discount_cents")).isEqualTo(4000L);
        assertThat(adminJdbc().queryForObject("select cycles_used from subscription_discount where id = ?", Integer.class, fixed)).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select cycles_used from subscription_discount where id = ?", Integer.class, percent)).isZero();
        // segundo ciclo esgota o fixo (ended_at); o terceiro cai no percentual
        create(t, "2026-08-15", "2026-09-15");
        assertThat(adminJdbc().queryForObject("select ended_at is not null from subscription_discount where id = ?", Boolean.class, fixed)).isTrue();
        assertThat(create(t, "2026-09-15", "2026-10-15").totalCents()).isEqualTo(13500L);
        // fixo maior que o valor da assinatura
        var big = tenant();
        subs.open(big.orgId(), new Discounts.Spec(Discounts.Kind.FIXED, 99999, 1, "COUPON", null));
        assertThat(column(invoice(big, 0), "total_cents")).isEqualTo(0L);
        assertThat(column(invoice(big, 0), "status")).isEqualTo("PAID");
    }

    @Test
    @DisplayName("CA7 e CA21 (RN-ASS-24): conceder, trocar e encerrar desconto gravam auditoria sem dado sensível")
    void discountAudit() {
        var t = opened();
        UUID a = discounts.grant(t.orgId(), new Discounts.Spec(Discounts.Kind.PERCENT, 10, 3, "PANEL", null), PANEL);
        UUID b = discounts.replace(t.orgId(), a, new Discounts.Spec(Discounts.Kind.FIXED, 2000, null, "PANEL", null), PANEL);
        discounts.end(t.orgId(), b, PANEL);
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'subscription.discount_granted'", t.orgId())).isEqualTo(1);
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'subscription.discount_replaced'", t.orgId())).isEqualTo(1);
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'subscription.discount_ended'", t.orgId())).isEqualTo(2); // a troca encerra o antigo
        assertThat(count("select count(*) from audit_log where organization_id = ? and action like 'subscription.discount%' and actor_type = 'PLATFORM_OWNER'", t.orgId())).isEqualTo(4);
    }

    @Test
    @DisplayName("CA8 (RN-ASS-25, D9): cupom de 100% na primeira fatura nasce paga, ativa a assinatura e publica FirstInvoicePaid uma vez com o cupom")
    void freeFirstInvoice() {
        var t = tenant();
        UUID coupon = UUID.randomUUID();
        subs.open(t.orgId(), new Discounts.Spec(Discounts.Kind.PERCENT, 100, 1, "COUPON", coupon));
        assertThat(column(invoice(t, 0), "status")).isEqualTo("PAID");
        assertThat(status(t)).isEqualTo("ACTIVE");
        assertThat(events).containsExactly(new FirstInvoicePaid(t.orgId(), invoice(t, 0), coupon));
    }

    @Test
    @DisplayName("CA7 (issue 1005, RN-ASS-06, 08): o Pix pago na página confirma pela tarefa e ativa; fatura paga não abre outro link")
    void payPix() {
        var t = opened();
        var who = coordinator(t);
        UUID first = invoice(t, 0);
        onPage(who, first, PaymentMethod.PIX, PaymentStatus.APPROVED);
        assertThat(status(t)).isEqualTo("AWAITING_PAYMENT");
        assertThat(job.runOnce()).isGreaterThanOrEqualTo(1);
        assertThat(column(first, "status")).isEqualTo("PAID");
        assertThat(column(first, "payment_method")).isEqualTo("PIX");
        assertThat(status(t)).isEqualTo("ACTIVE");
        assertThat(events).hasSize(1);
        assertThatThrownBy(() -> pay.pay(who, first, "k2", null)).isInstanceOf(ApiStatusException.class);
        job.runOnce();
        assertThat(events).hasSize(1);
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'subscription.invoice_paid'", t.orgId())).isEqualTo(1);
    }

    @Test
    @DisplayName("CA17 (issue 1005): a fatura do ciclo novo nasce em aberto, sem cobrança automática")
    void newCycleIsNotChargedAlone() {
        var t = opened();
        paid(coordinator(t), invoice(t, 0));
        clock.day("2026-07-15");
        job.runOnce();
        assertThat(count("select count(*) from subscription_invoice where organization_id = ?", t.orgId())).isEqualTo(2);
        assertThat(column(invoice(t, 1), "status")).isEqualTo("OPEN");
        assertThat(count("select count(*) from invoice_attempt where organization_id = ?", t.orgId())).isEqualTo(1);
    }

    @Test
    @DisplayName("CA10 (RN-ASS-08): recusa na página mantém a fatura aberta; pagar a fatura de uma assinatura Somente leitura devolve o acesso na hora")
    void refusedAndRecovery() {
        var t = opened();
        var who = coordinator(t);
        var refused = onPage(who, invoice(t, 0), PaymentMethod.CREDIT_CARD, PaymentStatus.REFUSED);
        pay.apply(t.orgId(), UUID.fromString(refused.reference()));
        assertThat(column(invoice(t, 0), "status")).isEqualTo("OPEN");
        clock.day("2026-07-10"); // 15 dias de atraso: Somente leitura
        job.runOnce();
        assertThat(status(t)).isEqualTo("READ_ONLY");
        paid(who, invoice(t, 0));
        assertThat(status(t)).isEqualTo("ACTIVE");
    }

    /** O valor que o link leva ao provedor. */
    private long charged(AccountPrincipal who, UUID invoice) {
        return sim.consult(br.com.ctcore.integration.PaymentGateway.Account.PLATFORM, onPage(who, invoice, PaymentMethod.PIX, PaymentStatus.PENDING).id()).amountCents();
    }

    @Test
    @DisplayName("RF-ASS-02 (RN-ASS-24): com cupom de R$ 40 e desconto de 10% do painel, a porta recebe 11000 (só o maior abatimento) e o 'Pagar' repetido reaproveita o link")
    void chargesBestDiscount() {
        var t = opened();
        var who = coordinator(t);
        discounts.grant(t.orgId(), new Discounts.Spec(Discounts.Kind.PERCENT, 10, 2, "PANEL", null), PANEL);
        discounts.grant(t.orgId(), new Discounts.Spec(Discounts.Kind.FIXED, 4000, 2, "COUPON", UUID.randomUUID()), PANEL);
        var made = create(t, "2026-07-15", "2026-08-15");
        assertThat(made.totalCents()).isEqualTo(11000L);
        assertThat(charged(who, made.id())).isEqualTo(11000L);
        assertThat(charged(who, made.id())).isEqualTo(11000L);
        assertThat(count("select count(*) from invoice_attempt where invoice_id = ?", made.id())).isEqualTo(1);
    }

    /** O banco como os fluxos o deixam (convite aceito, unidade a mais, professor com gestão, desativação e transferência): a assinatura não lê nenhum deles. */
    @Test
    @DisplayName("Issue 1266 (RN-ASS-20, RN-ACE-27, RN-ORG-06): convidar, desativar, ligar a gestão a um professor e transferir a coordenação não mudam a previsão nem a fatura seguinte")
    void administratorsDoNotChangeTheInvoice() {
        var t = opened();
        var who = coordinator(t);
        paid(who, invoice(t, 0));
        assertThat(subs.view(who).nextInvoice().totalCents()).isEqualTo(15000L);

        var invited = member(t, br.com.ctcore.identity.Role.ADMINISTRATOR);
        UUID unit = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name) values (?, ?, 'Zona Sul', ?)", unit, t.orgId(), "z" + unit.toString().substring(0, 12));
        adminJdbc().update("insert into account_link_unit (link_id, organization_id, unit_id) values (?, ?, ?)", invited.activeLinkId(), t.orgId(), unit);
        var teacher = member(t, br.com.ctcore.identity.Role.TEACHER);
        UUID managing = UUID.randomUUID();
        adminJdbc().update("insert into account_link (id, account_id, organization_id, role, status) values (?, ?, ?, 'ADMINISTRATOR', 'ACTIVE')", managing, teacher.accountId(), t.orgId());
        adminJdbc().update("insert into account_link_unit (link_id, organization_id, unit_id) values (?, ?, ?)", managing, t.orgId(), unit);
        assertThat(subs.view(who).nextInvoice().totalCents()).isEqualTo(15000L);
        adminJdbc().update("update account_link set status = 'ENDED' where id = ?", invited.activeLinkId());
        assertThat(subs.view(who).nextInvoice().totalCents()).isEqualTo(15000L);

        // transferência mantendo o antigo Coordenador como Administrador em duas unidades
        adminJdbc().update("update account_link set role = 'ADMINISTRATOR' where id = ?", who.activeLinkId());
        for (UUID kept : new UUID[] {t.unitId(), unit}) {
            adminJdbc().update("insert into account_link_unit (link_id, organization_id, unit_id) values (?, ?, ?)", who.activeLinkId(), t.orgId(), kept);
        }
        adminJdbc().update("update account_link set role = 'COORDINATOR' where id = ?", managing);

        clock.day("2026-07-15");
        job.runOnce();
        assertThat(invoices(t)).isEqualTo(2);
        assertThat(column(invoice(t, 1), "total_cents")).isEqualTo(15000L);
        assertThat(column(invoice(t, 1), "seats")).isEqualTo(0);
    }

    /** Fatura de antes da issue 1266: base mais três vagas de R$ 50,00. */
    private UUID invoiceWithSeats(Tenant t, long discount) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into subscription_invoice (id, organization_id, cycle_start, cycle_end, due_date, base_cents, seats, seat_unit_cents, seats_cents, "
                + "discount_cents, total_cents, status) values (?, ?, date '2026-05-15', date '2026-06-15', date '2026-05-25', 15000, 3, 5000, 15000, ?, ?, 'OPEN')",
                id, t.orgId(), discount, 30000 - discount);
        return id;
    }

    @Test
    @DisplayName("Issue 1266: a fatura antiga com vagas não muda; o histórico traz o valor cheio dela, o desconto e o total, e o pagamento cobra o total gravado")
    void oldInvoiceWithSeats() {
        for (long discount : new long[] {0, 3000}) {
            var t = opened();
            var who = coordinator(t);
            UUID old = invoiceWithSeats(t, discount);
            assertThat(subs.invoices(who)).filteredOn(i -> i.id().equals(old)).singleElement().satisfies(i -> {
                assertThat(i.baseCents()).isEqualTo(30000L);
                assertThat(i.discountCents()).isEqualTo(discount);
                assertThat(i.totalCents()).isEqualTo(30000L - discount);
            });
            assertThat(charged(who, old)).isEqualTo(30000L - discount);
            assertThat(column(old, "base_cents")).isEqualTo(15000L);
            assertThat(column(old, "seats")).isEqualTo(3);
            assertThat(column(old, "seats_cents")).isEqualTo(15000L);
            assertThat(column(old, "total_cents")).isEqualTo(30000L - discount);
        }
    }

    @Test
    @DisplayName("Issue 1266 (RN-ASS-20): de um preço programado antes, com valor de vaga, só o valor da assinatura vale na data")
    void scheduledPriceWithSeatValue() {
        adminJdbc().update("insert into subscription_price (base_cents, seat_cents, effective_from) values (20000, 6000, date '2026-07-15')");
        var t = opened();
        var who = coordinator(t);
        paid(who, invoice(t, 0));
        seatsAt(t, 3, "2026-06-20T12:00:00Z");
        assertThat(subs.view(who).nextInvoice().totalCents()).isEqualTo(20000L);
        clock.day("2026-07-15");
        job.runOnce();
        assertThat(column(invoice(t, 1), "total_cents")).isEqualTo(20000L);
        adminJdbc().update("delete from subscription_price where effective_from > date '2000-01-01'");
    }

    @Test
    @DisplayName("RF-ASS-02 (RN-ASS-08): pagar a fatura de uma assinatura Em atraso ou Suspensa devolve o acesso na hora")
    void paymentRestoresAccess() {
        var t = opened();
        var who = coordinator(t);
        clock.day("2026-07-01"); // 6 dias de atraso: Em atraso
        job.runOnce();
        assertThat(status(t)).isEqualTo("OVERDUE");
        paid(who, invoice(t, 0));
        assertThat(status(t)).isEqualTo("ACTIVE");
        var u = opened();
        var whoU = coordinator(u);
        clock.day("2026-08-20"); // 56 dias de atraso: Suspensa
        job.runOnce();
        assertThat(status(u)).isEqualTo("SUSPENDED");
        paid(whoU, invoice(u, 0));
        assertThat(status(u)).isEqualTo("ACTIVE");
    }

    @Test
    @DisplayName("RN-ASS-06: sem chave de idempotência, fatura de outra organização ou fatura reembolsada são recusados")
    void payValidation() {
        var t = opened();
        var other = opened();
        var who = coordinator(t);
        assertThatThrownBy(() -> pay.pay(who, invoice(t, 0), " ", null)).isInstanceOf(RuntimeException.class);
        assertThatThrownBy(() -> pay.pay(who, invoice(other, 0), "k", null)).isInstanceOf(ApiStatusException.class);
        adminJdbc().update("update subscription_invoice set status = 'REFUNDED' where id = ?", invoice(t, 0));
        assertThatThrownBy(() -> pay.pay(who, invoice(t, 0), "k", null)).isInstanceOf(ApiStatusException.class);
        assertThatThrownBy(() -> pay.pay(member(t, br.com.ctcore.identity.Role.ADMINISTRATOR), invoice(t, 0), "k", null))
                .isInstanceOf(org.springframework.security.access.AccessDeniedException.class);
    }

    @Test
    @DisplayName("CA19 (RN-ASS-23): preço novo com início em 29 dias é recusado; em 30 grava, avisa os Coordenadores, e a fatura gerada antes do início usa o preço antigo")
    void priceChange() {
        var t = opened();
        coordinator(t);
        var owner = new br.com.ctcore.audit.AuditActor(br.com.ctcore.audit.AuditActor.Type.PLATFORM_OWNER, null, "OWNER");
        assertThatThrownBy(() -> prices.schedule(owner, 20000L, LocalDate.parse("2026-07-14"))).isInstanceOf(RuntimeException.class);
        prices.schedule(owner, 20000L, LocalDate.parse("2026-07-15"));
        assertThat(count("select count(*) from notification where organization_id = ? and type = 'SUBSCRIPTION_PRICE_CHANGE'", t.orgId())).isEqualTo(1);
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'subscription.price_scheduled'", t.orgId())).isEqualTo(1);
        assertThat(create(t, "2026-07-01", "2026-08-01").totalCents()).isEqualTo(15000L);
        clock.day("2026-07-15");
        assertThat(create(t, "2026-07-15", "2026-08-01").totalCents()).isEqualTo(20000L);
    }

    @Test
    @DisplayName("Issue 1190 CA12 (RF-ASS-01, RN-ASS-26): em Suspensa a previsão vence em hoje mais 10 dias, nunca no passado, e traz o total da fatura que nasce ao pagar no mesmo dia")
    void forecastWhileSuspended() {
        var who = new AccountPrincipal[1];
        var t = owingSinceJuly(who, "2026-08-25");
        seatsAt(t, 2, "2026-08-18T12:00:00Z"); // depois do fim do ciclo
        seatsAt(t, 0, "2026-08-20T12:00:00Z");
        discounts.grant(t.orgId(), new Discounts.Spec(Discounts.Kind.PERCENT, 10, 3, "PANEL", null), PANEL);
        clock.day("2026-10-10");
        var forecast = subs.view(who[0]).nextInvoice();
        assertThat(forecast.dueDate()).isEqualTo(LocalDate.parse("2026-10-20"));
        paid(who[0], invoice(t, 1));
        assertThat(column(invoice(t, 2), "total_cents")).isEqualTo(forecast.totalCents()).isEqualTo(13500L);
        assertThat(column(invoice(t, 2), "due_date").toString()).isEqualTo("2026-10-20");
        assertThat(subs.view(who[0]).nextInvoice().dueDate()).isEqualTo(LocalDate.parse("2026-11-20"));
    }

    /** Paga na página no dia 20/06, com o link criado em {@code linkCreatedAt} (nulo: na mesma hora), e só processa em 23/06. */
    private Tenant paidOnThe20th(AccountPrincipal[] who, String linkCreatedAt) {
        var t = opened();
        who[0] = coordinator(t);
        clock.day("2026-06-20");
        var p = onPage(who[0], invoice(t, 0), PaymentMethod.PIX, PaymentStatus.APPROVED);
        if (linkCreatedAt != null) adminJdbc().update("update invoice_attempt set created_at = ?::timestamptz where id = ?", linkCreatedAt, UUID.fromString(p.reference()));
        clock.day("2026-06-23");
        pay.apply(t.orgId(), UUID.fromString(p.reference()));
        return t;
    }

    private Instant instant(String sql, Tenant t) {
        return adminJdbc().queryForObject(sql + " where organization_id = ?", OffsetDateTime.class, t.orgId()).toInstant();
    }

    @Test
    @DisplayName("Issue 1190 CA18 (RN-ASS-11, RN-PAG-10): paga em 20/06 e processada em 23/06, a fatura guarda 20/06, na volta da página e na lista, e o reembolso vale até 27/06; a ativação é do dia 23")
    void paidAtIsTheProviderDate() {
        var who = new AccountPrincipal[1];
        var t = paidOnThe20th(who, null);
        Instant on20 = Instant.parse("2026-06-20T15:00:00Z");
        assertThat(instant("select paid_at from subscription_invoice", t)).isEqualTo(on20);
        assertThat(instant("select activated_at from subscription", t)).isEqualTo(Instant.parse("2026-06-23T15:00:00Z"));
        UUID attempt = adminJdbc().queryForObject("select id from invoice_attempt where organization_id = ?", UUID.class, t.orgId());
        assertThat(pay.status(who[0], attempt).paidAt().toInstant()).isEqualTo(on20);
        assertThat(subs.invoices(who[0])).singleElement().satisfies(i -> assertThat(i.paidAt().toInstant()).isEqualTo(on20));

        adminJdbc().update("update organization set holder_document = '11222333000181' where id = ?", t.orgId());
        clock.day("2026-06-28");
        assertThatThrownBy(() -> refunds.register(t.orgId(), PANEL)).isInstanceOf(ApiStatusException.class);
        clock.day("2026-06-27");
        refunds.register(t.orgId(), PANEL);
        assertThat(column(invoice(t, 0), "status")).isEqualTo("REFUNDED");
    }

    @Test
    @DisplayName("Issue 1190 CA18 (RN-PAG-10): data do provedor anterior ao link vale a criação do link")
    void paidAtIsNeverBeforeTheLink() {
        assertThat(instant("select paid_at from subscription_invoice", paidOnThe20th(new AccountPrincipal[1], "2026-06-21T12:00:00Z"))).isEqualTo(Instant.parse("2026-06-21T12:00:00Z"));
    }
}
