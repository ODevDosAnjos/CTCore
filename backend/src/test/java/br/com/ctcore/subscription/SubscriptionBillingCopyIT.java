package br.com.ctcore.subscription;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doCallRealMethod;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.spy;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.mail.EmailService;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** #1238 (RN-ASS-07): os avisos da assinatura também ao E-mail das Faturas. */
class SubscriptionBillingCopyIT extends SubscriptionBase {
    private static final AuditActor PANEL = new AuditActor(AuditActor.Type.PLATFORM_OWNER, null, "PLATFORM_OWNER");
    private static final String BILLING = "faturas@exemplo.test";
    private static final String DUE_FIRST = "Fatura da assinatura vence em 25/06/2026";
    private static final String OVERDUE = "A assinatura do CTCore está em atraso";
    private static final String CREATED_JULY = "Nova fatura da assinatura, com vencimento em 25/07/2026";

    private void billingEmail(Tenant t, String address) {
        adminJdbc().update("update organization set billing_email = ? where id = ?", address, t.orgId());
    }

    private Tenant withBilling(String address) {
        Tenant t = opened();
        billingEmail(t, address);
        return t;
    }

    private static String address(AccountPrincipal who) {
        return "sub-" + who.accountId() + "@example.com";
    }

    private List<String> subjects(Tenant t, String to) {
        return adminJdbc().queryForList("select subject from email_message where organization_id = ? and to_email = ?", String.class, t.orgId(), to);
    }

    private List<String> bodies(Tenant t, String to) {
        return adminJdbc().queryForList("select body from email_message where organization_id = ? and to_email = ?", String.class, t.orgId(), to);
    }

    private List<String> recipients(Tenant t) {
        return adminJdbc().queryForList("select distinct to_email from email_message where organization_id = ?", String.class, t.orgId());
    }

    private int notifications(Tenant t, String type) {
        return count("select count(*) from notification where organization_id = ? and type = ?", t.orgId(), type);
    }

    /** A tarefa duas vezes no mesmo dia: a segunda não pode repetir nada. */
    private void twiceOn(String day) {
        on(day);
        job.runOnce();
    }

    @Test
    @DisplayName("vencimento 7 e 1 dia antes e atraso saem uma vez por endereço, ao Coordenador e ao E-mail das Faturas, com a tarefa repetida")
    void dueAndOverdueOncePerAddress() {
        var t = withBilling(BILLING);
        var who = coordinator(t);
        twiceOn("2026-06-18");
        assertThat(subjects(t, BILLING)).containsExactly(DUE_FIRST);
        assertThat(subjects(t, address(who))).containsExactly(DUE_FIRST);
        assertThat(bodies(t, BILLING).get(0)).contains("da academia Synthetic " + t.orgId(), "no valor de R$ 150,00, vence em 25/06/2026.",
                "O pagamento é feito pelo Coordenador", "E-mail das Faturas da academia.").doesNotContain("Para pagar, entre no CTCore");
        twiceOn("2026-06-24");
        twiceOn("2026-06-26");
        assertThat(subjects(t, BILLING)).containsExactlyInAnyOrder(DUE_FIRST, DUE_FIRST, OVERDUE);
        assertThat(subjects(t, address(who))).filteredOn(s -> s.equals(DUE_FIRST) || s.equals(OVERDUE)).containsExactlyInAnyOrder(DUE_FIRST, DUE_FIRST, OVERDUE);
        assertThat(bodies(t, BILLING)).anySatisfy(body -> assertThat(body).contains("A assinatura do CTCore da academia Synthetic " + t.orgId() + " está em atraso."));
        assertThat(recipients(t)).containsExactlyInAnyOrder(BILLING, address(who));
    }

    @Test
    @DisplayName("endereço igual ao do Coordenador, com maiúsculas e espaços, não recebe duas vezes; a fatura gerada chega a ele uma vez")
    void sameAddressAsCoordinator() {
        var t = opened();
        var who = coordinator(t);
        billingEmail(t, "  " + address(who).toUpperCase(java.util.Locale.ROOT) + " ");
        twiceOn("2026-06-18");
        twiceOn("2026-06-26");
        assertThat(adminJdbc().queryForList("select subject from email_message where organization_id = ? and lower(btrim(to_email)) = ?", String.class, t.orgId(), address(who)))
                .filteredOn(s -> s.equals(DUE_FIRST) || s.equals(OVERDUE)).containsExactlyInAnyOrder(DUE_FIRST, OVERDUE);
        assertThat(recipients(t)).containsExactly(address(who));

        clock.day("2026-06-15");
        var other = opened();
        var coordinator = coordinator(other);
        billingEmail(other, address(coordinator));
        paid(coordinator, invoice(other, 0));
        twiceOn("2026-07-15");
        assertThat(subjects(other, address(coordinator))).containsExactly(CREATED_JULY);
    }

    @Test
    @DisplayName("sem E-mail das Faturas (nulo ou em branco), só o Coordenador é avisado, como antes")
    void noBillingAddress() {
        for (String blank : new String[] {null, "   "}) {
            clock.day("2026-06-15");
            var t = opened();
            var who = coordinator(t);
            billingEmail(t, blank);
            twiceOn("2026-06-18");
            twiceOn("2026-06-26");
            paid(who, invoice(t, 0));
            twiceOn("2026-07-15");
            assertThat(recipients(t)).containsExactly(address(who));
            assertThat(subjects(t, address(who))).contains(DUE_FIRST, OVERDUE).noneMatch(s -> s.startsWith("Nova fatura"));
            assertThat(invoices(t)).isEqualTo(2);
        }
    }

    @Test
    @DisplayName("fatura gerada: uma vez, com valor e data, só ao E-mail das Faturas e sem sino; a de R$ 0 não avisa")
    void invoiceGenerated() {
        var t = withBilling(BILLING);
        var who = coordinator(t);
        paid(who, invoice(t, 0));
        var free = withBilling("gratis@exemplo.test");
        paid(coordinator(free), invoice(free, 0));
        discounts.grant(free.orgId(), new Discounts.Spec(Discounts.Kind.PERCENT, 100, 5, "PANEL", null), PANEL);
        int bell = count("select count(*) from notification where organization_id = ?", t.orgId());
        twiceOn("2026-07-15");
        assertThat(subjects(t, BILLING)).containsExactly(CREATED_JULY);
        assertThat(bodies(t, BILLING).get(0)).contains("no valor de R$ 150,00, foi gerada e vence em 25/07/2026.");
        assertThat(recipients(t)).containsExactly(BILLING);
        assertThat(count("select count(*) from notification where organization_id = ?", t.orgId())).isEqualTo(bell);
        assertThat(invoices(free)).isEqualTo(2);
        assertThat(recipients(free)).isEmpty();
    }

    @Test
    @DisplayName("fatura gerada no recomeço depois da suspensão também chega ao E-mail das Faturas")
    void invoiceGeneratedOnRestart() {
        var who = new AccountPrincipal[1];
        var t = owingSinceJuly(who, "2026-08-25");
        billingEmail(t, BILLING);
        clock.day("2026-10-10");
        paid(who[0], invoice(t, 1));
        assertThat(subjects(t, BILLING)).containsExactly("Nova fatura da assinatura, com vencimento em 20/10/2026");
        twiceOn("2026-10-10");
        assertThat(subjects(t, BILLING)).hasSize(1);
    }

    @Test
    @DisplayName("com a fatura paga, nenhum aviso de vencimento vai ao E-mail das Faturas")
    void paidInvoice() {
        var t = withBilling(BILLING);
        paid(coordinator(t), invoice(t, 0));
        twiceOn("2026-06-18");
        twiceOn("2026-06-24");
        twiceOn("2026-06-26");
        assertThat(subjects(t, BILLING)).isEmpty();
        assertThat(notifications(t, "SUBSCRIPTION_INVOICE_DUE")).isZero();
    }

    @Test
    @DisplayName("duas organizações com o mesmo endereço: cada uma manda a sua mensagem, com a própria academia; o endereço de uma não aparece na outra")
    void organizationsStayApart() {
        var a = withBilling(BILLING);
        var b = withBilling(BILLING);
        var c = withBilling("outra@exemplo.test");
        var whoA = coordinator(a);
        var whoB = coordinator(b);
        var whoC = coordinator(c);
        twiceOn("2026-06-18");
        assertThat(subjects(a, BILLING)).containsExactly(DUE_FIRST);
        assertThat(subjects(b, BILLING)).containsExactly(DUE_FIRST);
        assertThat(bodies(a, BILLING).get(0)).contains(a.orgId().toString()).doesNotContain(b.orgId().toString(), c.orgId().toString());
        assertThat(bodies(b, BILLING).get(0)).contains(b.orgId().toString()).doesNotContain(a.orgId().toString(), c.orgId().toString());
        assertThat(recipients(a)).containsExactlyInAnyOrder(BILLING, address(whoA));
        assertThat(recipients(b)).containsExactlyInAnyOrder(BILLING, address(whoB));
        assertThat(recipients(c)).containsExactlyInAnyOrder("outra@exemplo.test", address(whoC));
        assertThat(count("select count(*) from email_message where to_email = ?", BILLING)).isEqualTo(2);
    }

    @Test
    @DisplayName("Coordenador trocado entre duas rodadas: o novo é avisado e a cópia não repete, mesmo que o anterior tenha o endereço do campo")
    void newCoordinatorDoesNotRepeatTheCopy() {
        var t = withBilling(BILLING);
        var first = coordinator(t);
        on("2026-06-18");
        adminJdbc().update("update account_link set status = 'ENDED' where id = ?", first.activeLinkId());
        var second = coordinator(t);
        job.runOnce();
        assertThat(subjects(t, address(second))).containsExactly(DUE_FIRST);
        assertThat(subjects(t, BILLING)).containsExactly(DUE_FIRST);
        // Quem deixou de coordenar não conta mais na comparação: o endereço dele no campo volta a receber a cópia.
        billingEmail(t, address(first));
        on("2026-06-24");
        assertThat(subjects(t, address(first))).containsExactlyInAnyOrder(DUE_FIRST, DUE_FIRST);
    }

    private EmailService failingOnce() {
        EmailService failing = spy(email);
        doThrow(new IllegalStateException("fila fora")).doCallRealMethod().when(failing)
                .enqueue(any(), any(), any(), anyString(), anyString(), any(), anyBoolean());
        return failing;
    }

    @Test
    @DisplayName("a fila falha no aviso de vencimento: nada fica gravado e a rodada seguinte entrega os dois")
    void failureKeepsNothingAndTheNextRunDelivers() {
        var t = withBilling(BILLING);
        var who = coordinator(t);
        var flaky = new SubscriptionDailyJob(tx, jdbc, subs, pay, new SubscriptionNotices(notifications, failingOnce(), messages, jdbc), clock);
        clock.day("2026-06-18");
        flaky.runOnce();
        assertThat(notifications(t, "SUBSCRIPTION_INVOICE_DUE")).isZero();
        assertThat(recipients(t)).isEmpty();
        flaky.runOnce();
        assertThat(notifications(t, "SUBSCRIPTION_INVOICE_DUE")).isEqualTo(1);
        assertThat(subjects(t, BILLING)).containsExactly(DUE_FIRST);
        assertThat(subjects(t, address(who))).containsExactly(DUE_FIRST);
    }

    @Test
    @DisplayName("a fila falha na fatura gerada: a fatura também se desfaz e a rodada seguinte cria as duas coisas")
    void failureUndoesTheInvoice() {
        var t = withBilling(BILLING);
        paid(coordinator(t), invoice(t, 0));
        var flakyNotices = new SubscriptionNotices(notifications, failingOnce(), messages, jdbc);
        var flakySubs = new Subscriptions(jdbc, tx, permissions, invoicing, discounts, seats, audit, events::add, flakyNotices, clock);
        var flaky = new SubscriptionDailyJob(tx, jdbc, flakySubs, pay, flakyNotices, clock);
        clock.day("2026-07-15");
        flaky.runOnce();
        assertThat(invoices(t)).isEqualTo(1);
        assertThat(recipients(t)).isEmpty();
        flaky.runOnce();
        assertThat(invoices(t)).isEqualTo(2);
        assertThat(subjects(t, BILLING)).containsExactly(CREATED_JULY);
    }

    @Test
    @DisplayName("mudança de situação, suspensão pelo painel, fim da cortesia, reajuste e reajuste cancelado não vão ao E-mail das Faturas")
    void otherNoticesStayWithTheCoordinator() {
        var t = withBilling(BILLING);
        var who = coordinator(t);
        paid(who, invoice(t, 0));
        UUID price = prices.schedule(PANEL, 20000L, 6000L, LocalDate.parse("2026-08-01"));
        prices.cancel(PANEL, price);
        courtesies.grant(t.orgId(), 30, PANEL);
        twiceOn("2026-08-07");
        twiceOn("2026-08-13");
        new PlatformSubscriptionActions(jdbc, tx, subs, discounts, notices, audit, clock).suspend(t.orgId(), "teste", PANEL);
        for (String type : List.of("SUBSCRIPTION_PRICE_CHANGE", "SUBSCRIPTION_PRICE_CANCELED", "SUBSCRIPTION_COURTESY_ENDING", "SUBSCRIPTION_STATUS_CHANGE")) {
            assertThat(notifications(t, type)).as(type).isPositive();
        }
        assertThat(recipients(t)).containsExactly(address(who));
    }
}
