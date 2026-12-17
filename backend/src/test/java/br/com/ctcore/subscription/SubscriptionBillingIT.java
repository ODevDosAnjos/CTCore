package br.com.ctcore.subscription;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.integration.simulated.SimulatedPaymentGateway;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Faturas, descontos, abertura, pagamento e preço (RN-ASS-06, 07, 08, 12, 20 a 25). */
class SubscriptionBillingIT extends SubscriptionBase {
    static final AuditActor PANEL = new AuditActor(AuditActor.Type.PLATFORM_OWNER, null, null);
    static final String CARD = "sim-card-4242-" + UUID.randomUUID();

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
    @DisplayName("CA9 (RN-ASS-06, 08): Pix fica pendente com o código, confirma pela tarefa e ativa; repetir não cobra de novo; só o Coordenador paga")
    void payPix() {
        var t = opened();
        var who = coordinator(t);
        UUID first = invoice(t, 0);
        var pending = pay.pay(who, first, "PIX", null, false, "k1", "127.0.0.1");
        assertThat(pending.status()).isEqualTo("PENDING");
        assertThat(pending.pixCode()).startsWith("SIMULADOR-PIX-");
        assertThat(pay.pay(who, first, "PIX", null, false, "k1", "127.0.0.1").pixCode()).isEqualTo(pending.pixCode());
        assertThat(status(t)).isEqualTo("AWAITING_PAYMENT");
        ((SimulatedPaymentGateway) gateway).approve(adminJdbc().queryForObject("select gateway_charge_id from subscription_invoice where id = ?", String.class, first));
        assertThat(job.runOnce()).isGreaterThanOrEqualTo(1);
        assertThat(column(first, "status")).isEqualTo("PAID");
        assertThat(column(first, "payment_method")).isEqualTo("PIX");
        assertThat(status(t)).isEqualTo("ACTIVE");
        assertThat(events).hasSize(1);
        assertThat(pay.pay(who, first, "PIX", null, false, "k2", "127.0.0.1").status()).isEqualTo("PAID");
        assertThat(events).hasSize(1);
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'subscription.invoice_paid'", t.orgId())).isEqualTo(1);
    }

    @Test
    @DisplayName("CA9: cartão aprovado quita na hora; com renovação automática guarda só a referência e a fatura do ciclo seguinte é cobrada sozinha; o número nunca é gravado")
    void payCardAndRenew() {
        var t = opened();
        var who = coordinator(t);
        assertThat(pay.pay(who, invoice(t, 0), "CREDIT_CARD", CARD, true, "c1", null).status()).isEqualTo("PAID");
        assertThat(status(t)).isEqualTo("ACTIVE");
        String ref = adminJdbc().queryForObject("select card_reference from subscription where organization_id = ?", String.class, t.orgId());
        assertThat(ref).startsWith("sim-saved-4242-").isNotEqualTo(CARD);
        assertThat(adminJdbc().queryForObject("select renew_automatically from subscription where organization_id = ?", Boolean.class, t.orgId())).isTrue();
        assertThat(count("select count(*) from audit_log where organization_id = ? and (cast(before_data as text) like ? or cast(after_data as text) like ?)", t.orgId(), "%4242%", "%4242%")).isZero();
        clock.day("2026-07-15");
        job.runOnce();
        assertThat(count("select count(*) from subscription_invoice where organization_id = ? and status = 'PAID'", t.orgId())).isEqualTo(2);
        assertThat(status(t)).isEqualTo("ACTIVE");
    }

    @Test
    @DisplayName("CA10 (RN-ASS-08): cartão recusado mantém a fatura aberta; pagar a fatura de uma assinatura Somente leitura devolve o acesso na hora")
    void refusedAndRecovery() {
        var t = opened();
        var who = coordinator(t);
        assertThat(pay.pay(who, invoice(t, 0), "CREDIT_CARD", "sim-card-0002-" + UUID.randomUUID(), false, "r1", null).status()).isEqualTo("REFUSED");
        assertThat(column(invoice(t, 0), "status")).isEqualTo("OPEN");
        clock.day("2026-07-10"); // 15 dias de atraso: Somente leitura
        job.runOnce();
        assertThat(status(t)).isEqualTo("READ_ONLY");
        assertThat(pay.pay(who, invoice(t, 0), "CREDIT_CARD", CARD, false, "r2", null).status()).isEqualTo("PAID");
        assertThat(status(t)).isEqualTo("ACTIVE");
    }

    private long charged(UUID invoice) {
        return gateway.consult((String) column(invoice, "gateway_charge_id")).amountCents();
    }

    @Test
    @DisplayName("RF-ASS-02 (RN-ASS-24): com cupom de R$ 40 e desconto de 10% do painel, pico 3, a porta recebe 26000 (só o maior abatimento) e o Pix repetido não cobra de novo")
    void chargesBestDiscount() {
        var t = opened();
        var who = coordinator(t);
        discounts.grant(t.orgId(), new Discounts.Spec(Discounts.Kind.PERCENT, 10, 2, "PANEL", null), PANEL);
        discounts.grant(t.orgId(), new Discounts.Spec(Discounts.Kind.FIXED, 4000, 2, "COUPON", UUID.randomUUID()), PANEL);
        var made = create(t, "2026-07-15", "2026-08-15", 3);
        assertThat(made.totalCents()).isEqualTo(26000L);
        assertThat(pay.pay(who, made.id(), "PIX", null, false, "d1", null).status()).isEqualTo("PENDING");
        assertThat(charged(made.id())).isEqualTo(26000L);
        assertThat(pay.pay(who, made.id(), "PIX", null, false, "d1", null).status()).isEqualTo("PENDING");
        assertThat(charged(made.id())).isEqualTo(26000L);
    }

    @Test
    @DisplayName("RF-ASS-02 (RN-ASS-22): Administrador incluído depois do fechamento não entra na fatura em aberto; a fatura seguinte inclui")
    void newSeatOutsideOpenInvoice() {
        var t = opened();
        var who = coordinator(t);
        adminJdbc().update("insert into admin_seat_log (organization_id, seats, occurred_at) values (?, 1, ?::timestamptz)", t.orgId(), "2026-06-20T12:00:00Z"); // Administrador entra depois do fechamento
        UUID first = invoice(t, 0);
        assertThat(pay.pay(who, first, "PIX", null, false, "s1", null).status()).isEqualTo("PENDING");
        assertThat(charged(first)).isEqualTo(15000L);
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
        assertThat(pay.pay(who, invoice(t, 0), "CREDIT_CARD", CARD, false, "a1", null).status()).isEqualTo("PAID");
        assertThat(status(t)).isEqualTo("ACTIVE");
        var u = opened();
        var whoU = coordinator(u);
        clock.day("2026-08-20"); // 56 dias de atraso: Suspensa
        job.runOnce();
        assertThat(status(u)).isEqualTo("SUSPENDED");
        assertThat(pay.pay(whoU, invoice(u, 0), "CREDIT_CARD", CARD, false, "a2", null).status()).isEqualTo("PAID");
        assertThat(status(u)).isEqualTo("ACTIVE");
    }

    @Test
    @DisplayName("RN-ASS-06: método inválido, sem chave de idempotência, fatura de outra organização ou fatura reembolsada são recusados")
    void payValidation() {
        var t = opened();
        var other = opened();
        var who = coordinator(t);
        assertThatThrownBy(() -> pay.pay(who, invoice(t, 0), "CASH", null, false, "k", null)).isInstanceOf(RuntimeException.class);
        assertThatThrownBy(() -> pay.pay(who, invoice(t, 0), "PIX", null, false, " ", null)).isInstanceOf(RuntimeException.class);
        assertThatThrownBy(() -> pay.pay(who, invoice(t, 0), "CREDIT_CARD", null, false, "k", null)).isInstanceOf(RuntimeException.class);
        assertThatThrownBy(() -> pay.pay(who, invoice(other, 0), "PIX", null, false, "k", null)).isInstanceOf(ApiStatusException.class);
        adminJdbc().update("update subscription_invoice set status = 'REFUNDED' where id = ?", invoice(t, 0));
        assertThatThrownBy(() -> pay.pay(who, invoice(t, 0), "PIX", null, false, "k", null)).isInstanceOf(ApiStatusException.class);
        assertThatThrownBy(() -> pay.pay(member(t, br.com.ctcore.identity.Role.ADMINISTRATOR), invoice(t, 0), "PIX", null, false, "k", null))
                .isInstanceOf(org.springframework.security.access.AccessDeniedException.class);
    }

    @Test
    @DisplayName("CA19 (RN-ASS-23): preço novo com início em 29 dias é recusado; em 30 grava, avisa os Coordenadores, e a fatura gerada antes do início usa o preço antigo")
    void priceChange() {
        var t = opened();
        coordinator(t);
        assertThatThrownBy(() -> prices.schedule(20000, 6000, LocalDate.parse("2026-07-14"))).isInstanceOf(RuntimeException.class);
        prices.schedule(20000, 6000, LocalDate.parse("2026-07-15"));
        assertThat(count("select count(*) from notification where organization_id = ? and type = 'SUBSCRIPTION_PRICE_CHANGE'", t.orgId())).isEqualTo(1);
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'subscription.price_scheduled'", t.orgId())).isEqualTo(1);
        assertThat(create(t, "2026-07-01", "2026-08-01", 1).totalCents()).isEqualTo(20000L);
        clock.day("2026-07-15");
        assertThat(create(t, "2026-07-15", "2026-08-01", 1).totalCents()).isEqualTo(26000L);
    }
}
