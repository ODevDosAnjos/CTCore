package br.com.ctcore.subscription;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.integration.PaymentMethod;
import br.com.ctcore.integration.PaymentStatus;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Faturas, descontos, abertura, pagamento e preço (RN-ASS-06, 07, 08, 12, 20 a 25). */
class SubscriptionBillingIT extends SubscriptionBase {
    static final AuditActor PANEL = new AuditActor(AuditActor.Type.PLATFORM_OWNER, null, null);
    private Invoicing.Created create(Tenant t, String start, String end, int seatCount) {
        return Scope.run(tx, t.orgId(), () -> invoicing.create(t.orgId(), LocalDate.parse(start), LocalDate.parse(end), clock.instant().atZone(Subscriptions.ZONE).toLocalDate(), seatCount));
    }

    private Object column(UUID invoice, String column) {
        return adminJdbc().queryForObject("select " + column + " from subscription_invoice where id = ?", Object.class, invoice);
    }

    @Test
    @DisplayName("CA20 e RN-ASS-12: a organização nova ganha só a própria assinatura, aguardando pagamento, com a primeira fatura de R$ 150,00 sem vagas, vencendo em 10 dias")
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
    @DisplayName("CA4 (RN-ASS-20, 23): a fatura grava a composição inteira; com pico 3 o total é 15000 + 3 x 5000")
    void composition() {
        var t = opened();
        var made = create(t, "2026-07-15", "2026-08-15", 3);
        assertThat(made.totalCents()).isEqualTo(30000L);
        assertThat(column(made.id(), "base_cents")).isEqualTo(15000L);
        assertThat(column(made.id(), "seats")).isEqualTo(3);
        assertThat(column(made.id(), "seat_unit_cents")).isEqualTo(5000L);
        assertThat(column(made.id(), "seats_cents")).isEqualTo(15000L);
        assertThat(column(made.id(), "discount_cents")).isEqualTo(0L);
        assertThat(column(made.id(), "due_date").toString()).isEqualTo("2026-07-25");
    }

    @Test
    @DisplayName("CA6 (RN-ASS-24): vale o desconto de maior abatimento e só ele gasta um ciclo; o fixo acima do subtotal zera a fatura, nunca negativa, e ela nasce paga")
    void bestDiscount() {
        var t = opened();
        UUID percent = discounts.grant(t.orgId(), new Discounts.Spec(Discounts.Kind.PERCENT, 10, 2, "PANEL", null), PANEL);
        UUID fixed = discounts.grant(t.orgId(), new Discounts.Spec(Discounts.Kind.FIXED, 4000, 2, "COUPON", UUID.randomUUID()), PANEL);
        var made = create(t, "2026-07-15", "2026-08-15", 3);
        assertThat(made.totalCents()).isEqualTo(26000L);
        assertThat(column(made.id(), "discount_cents")).isEqualTo(4000L);
        assertThat(adminJdbc().queryForObject("select cycles_used from subscription_discount where id = ?", Integer.class, fixed)).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select cycles_used from subscription_discount where id = ?", Integer.class, percent)).isZero();
        // segundo ciclo esgota o fixo (ended_at); o terceiro cai no percentual
        create(t, "2026-08-15", "2026-09-15", 3);
        assertThat(adminJdbc().queryForObject("select ended_at is not null from subscription_discount where id = ?", Boolean.class, fixed)).isTrue();
        assertThat(create(t, "2026-09-15", "2026-10-15", 3).totalCents()).isEqualTo(27000L);
        // fixo maior que o subtotal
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
    @DisplayName("RF-ASS-02 (RN-ASS-24): com cupom de R$ 40 e desconto de 10% do painel, pico 3, a porta recebe 26000 (só o maior abatimento) e o 'Pagar' repetido reaproveita o link")
    void chargesBestDiscount() {
        var t = opened();
        var who = coordinator(t);
        discounts.grant(t.orgId(), new Discounts.Spec(Discounts.Kind.PERCENT, 10, 2, "PANEL", null), PANEL);
        discounts.grant(t.orgId(), new Discounts.Spec(Discounts.Kind.FIXED, 4000, 2, "COUPON", UUID.randomUUID()), PANEL);
        var made = create(t, "2026-07-15", "2026-08-15", 3);
        assertThat(made.totalCents()).isEqualTo(26000L);
        assertThat(charged(who, made.id())).isEqualTo(26000L);
        assertThat(charged(who, made.id())).isEqualTo(26000L);
        assertThat(count("select count(*) from invoice_attempt where invoice_id = ?", made.id())).isEqualTo(1);
    }

    @Test
    @DisplayName("RF-ASS-02 (RN-ASS-22): Administrador incluído depois do fechamento não entra na fatura em aberto; a fatura seguinte inclui")
    void newSeatOutsideOpenInvoice() {
        var t = opened();
        var who = coordinator(t);
        adminJdbc().update("insert into admin_seat_log (organization_id, seats, occurred_at) values (?, 1, ?::timestamptz)", t.orgId(), "2026-06-20T12:00:00Z"); // Administrador entra depois do fechamento
        UUID first = invoice(t, 0);
        assertThat(charged(who, first)).isEqualTo(15000L);
        int peak = Scope.run(tx, t.orgId(), () -> seats.peak(t.orgId(), LocalDate.parse("2026-06-15"), LocalDate.parse("2026-07-15")));
        assertThat(peak).isEqualTo(1);
        assertThat(create(t, "2026-07-15", "2026-08-15", peak).totalCents()).isEqualTo(20000L);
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
        assertThatThrownBy(() -> prices.schedule(owner, 20000L, 6000L, LocalDate.parse("2026-07-14"))).isInstanceOf(RuntimeException.class);
        prices.schedule(owner, 20000L, 6000L, LocalDate.parse("2026-07-15"));
        assertThat(count("select count(*) from notification where organization_id = ? and type = 'SUBSCRIPTION_PRICE_CHANGE'", t.orgId())).isEqualTo(1);
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'subscription.price_scheduled'", t.orgId())).isEqualTo(1);
        assertThat(create(t, "2026-07-01", "2026-08-01", 1).totalCents()).isEqualTo(20000L);
        clock.day("2026-07-15");
        assertThat(create(t, "2026-07-15", "2026-08-01", 1).totalCents()).isEqualTo(26000L);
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
        assertThat(column(invoice(t, 2), "total_cents")).isEqualTo(forecast.totalCents()).isEqualTo(22500L);
        assertThat(column(invoice(t, 2), "due_date").toString()).isEqualTo("2026-10-20");
        assertThat(subs.view(who[0]).nextInvoice().dueDate()).isEqualTo(LocalDate.parse("2026-11-20"));
    }
}
