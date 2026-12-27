package br.com.ctcore.subscription;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.spy;
import static org.mockito.Mockito.when;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.IdentityException;
import br.com.ctcore.integration.PaymentGateway;
import java.time.LocalDate;
import br.com.ctcore.identity.Role;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Tarefa diária, situações, cancelamento, cortesia e reembolso (RN-ASS-07 a 14, 16, 17). */
class SubscriptionLifecycleIT extends SubscriptionBase {
    static final AuditActor PANEL = new AuditActor(AuditActor.Type.PLATFORM_OWNER, null, "PLATFORM_OWNER");

    private int notices(Tenant t, String type) {
        return count("select count(*) from notification where organization_id = ? and type = ?", t.orgId(), type);
    }

    private void paid(Tenant t, AccountPrincipal who, int index) {
        paid(who, invoice(t, index));
        assertThat(adminJdbc().queryForObject("select status from subscription_invoice where id = ?", String.class, invoice(t, index))).isEqualTo("PAID");
    }

    private void runOn(String day) {
        clock.day(day);
        job.runOnce();
    }

    @Test
    @DisplayName("CA11, CA21 (RN-ASS-14, 16): a fatura sem pagamento leva a Em atraso, Somente leitura, Suspensa, Cancelada e Encerrada; cada mudança é auditada pelo SYSTEM e nada é apagado")
    void situations() {
        var t = opened();
        coordinator(t);
        String[][] steps = {{"2026-06-25", "AWAITING_PAYMENT"}, {"2026-06-26", "OVERDUE"}, {"2026-07-02", "OVERDUE"}, {"2026-07-03", "READ_ONLY"}, {"2026-07-25", "READ_ONLY"},
                {"2026-07-26", "SUSPENDED"}, {"2026-10-23", "SUSPENDED"}, {"2026-10-24", "CANCELED"}, {"2026-11-22", "CANCELED"}, {"2026-11-23", "CLOSED"}};
        int invoices = count("select count(*) from subscription_invoice where organization_id = ?", t.orgId());
        int units = count("select count(*) from unit where organization_id = ?", t.orgId());
        int links = count("select count(*) from account_link where organization_id = ?", t.orgId());
        int audits = 0;
        for (String[] step : steps) {
            runOn(step[0]);
            assertThat(status(t)).as(step[0]).isEqualTo(step[1]);
            assertThat(count("select count(*) from subscription_invoice where organization_id = ?", t.orgId())).isEqualTo(invoices);
            assertThat(count("select count(*) from unit where organization_id = ?", t.orgId())).isEqualTo(units);
            assertThat(count("select count(*) from account_link where organization_id = ?", t.orgId())).isEqualTo(links);
            int now = count("select count(*) from audit_log where organization_id = ?", t.orgId());
            assertThat(now).isGreaterThanOrEqualTo(audits);
            audits = now;
        }
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'subscription.status_changed' and actor_type = 'SYSTEM' "
                + "and before_data is not null and after_data is not null", t.orgId())).isEqualTo(5);
        assertThat(notices(t, "SUBSCRIPTION_OVERDUE")).isEqualTo(1);
    }

    @Test
    @DisplayName("RF-ASS-04 (R8): entrar em atraso avisa o Coordenador, não o Administrador, com e-mail urgente, uma vez só mesmo que a tarefa rode de novo")
    void overdueNoticeToCoordinators() {
        var t = opened();
        var first = coordinator(t);
        var admin = member(t, Role.ADMINISTRATOR);
        runOn("2026-06-25");
        assertThat(notices(t, "SUBSCRIPTION_OVERDUE")).isZero();
        runOn("2026-06-26");
        runOn("2026-06-26");
        String sql = "select count(*) from notification n join account_link l on l.id = n.link_id where n.organization_id = ? and n.type = 'SUBSCRIPTION_OVERDUE' and l.account_id = ?";
        assertThat(count(sql, t.orgId(), first.accountId())).isEqualTo(1);
        assertThat(count(sql, t.orgId(), admin.accountId())).isZero();
        var mails = adminJdbc().queryForList("select to_email from email_message where organization_id = ? and template = 'NOTIFICATION_URGENT' and subject = 'A assinatura do CTCore está em atraso'", t.orgId());
        assertThat(mails).extracting(m -> m.get("to_email")).containsExactly("sub-" + first.accountId() + "@example.com");
    }

    @Test
    @DisplayName("CA12 (D5): um dia antes de a situação mudar o Coordenador recebe um aviso, uma vez só mesmo que a tarefa rode de novo")
    void changeNotice() {
        var t = opened();
        coordinator(t);
        runOn("2026-06-25");
        runOn("2026-06-25");
        assertThat(notices(t, "SUBSCRIPTION_STATUS_CHANGE")).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select params ->> 'status' from notification where organization_id = ? and type = 'SUBSCRIPTION_STATUS_CHANGE'", String.class, t.orgId()))
                .isEqualTo("OVERDUE");
    }

    @Test
    @DisplayName("CA13 (RN-ASS-07): aviso de vencimento 7 e 1 dia antes, uma vez cada; com a fatura paga nada sai")
    void dueNotices() {
        var t = opened();
        var who = coordinator(t);
        var paidOrg = opened();
        paid(paidOrg, coordinator(paidOrg), 0);
        runOn("2026-06-17");
        assertThat(notices(t, "SUBSCRIPTION_INVOICE_DUE")).isZero();
        runOn("2026-06-18");
        runOn("2026-06-18");
        assertThat(notices(t, "SUBSCRIPTION_INVOICE_DUE")).isEqualTo(1);
        runOn("2026-06-24");
        assertThat(notices(t, "SUBSCRIPTION_INVOICE_DUE")).isEqualTo(2);
        assertThat(notices(paidOrg, "SUBSCRIPTION_INVOICE_DUE")).isZero();
        assertThat(who).isNotNull();
    }

    @Test
    @DisplayName("CA4, CA5 (RN-ASS-20, 22): no fim do ciclo nasce a fatura com o pico do ciclo que passou; a saída do Administrador só reduz a fatura do ciclo depois; a tarefa não duplica")
    void generation() {
        var t = opened();
        var who = coordinator(t);
        paid(t, who, 0);
        adminJdbc().update("insert into admin_seat_log (organization_id, seats, occurred_at) values (?, 2, '2026-06-20T12:00:00Z')", t.orgId());
        adminJdbc().update("insert into admin_seat_log (organization_id, seats, occurred_at) values (?, 1, '2026-07-01T12:00:00Z')", t.orgId());
        runOn("2026-07-14");
        assertThat(count("select count(*) from subscription_invoice where organization_id = ?", t.orgId())).isEqualTo(1);
        runOn("2026-07-15");
        runOn("2026-07-15");
        assertThat(count("select count(*) from subscription_invoice where organization_id = ?", t.orgId())).isEqualTo(2);
        assertThat(adminJdbc().queryForObject("select total_cents from subscription_invoice where id = ?", Long.class, invoice(t, 1))).isEqualTo(25000L);
        assertThat(adminJdbc().queryForObject("select seats from subscription_invoice where id = ?", Integer.class, invoice(t, 1))).isEqualTo(2);
        assertThat(adminJdbc().queryForObject("select cycle_end from subscription where organization_id = ?", LocalDate.class, t.orgId())).isEqualTo(LocalDate.parse("2026-08-15"));
        paid(t, who, 1);
        runOn("2026-08-15");
        assertThat(adminJdbc().queryForObject("select total_cents from subscription_invoice where id = ?", Long.class, invoice(t, 2))).isEqualTo(20000L);
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'subscription.invoice_generated' and actor_type = 'SYSTEM'", t.orgId())).isEqualTo(2);
    }

    @Test
    @DisplayName("RN-ASS-20 (D2): fim de ciclo em dia que o mês seguinte não tem cai no último dia do mês")
    void shortMonth() {
        assertThat(Subscriptions.nextEnd(LocalDate.parse("2026-01-31"), 31)).isEqualTo(LocalDate.parse("2026-02-28"));
        assertThat(Subscriptions.nextEnd(LocalDate.parse("2026-02-28"), 31)).isEqualTo(LocalDate.parse("2026-03-31"));
        assertThat(Subscriptions.nextEnd(LocalDate.parse("2026-12-15"), 15)).isEqualTo(LocalDate.parse("2027-01-15"));
        assertThat(Subscriptions.money(15000)).isEqualTo("R$ 150,00");
        assertThat(Subscriptions.date(LocalDate.parse("2026-06-05"))).isEqualTo("05/06/2026");
    }

    @Test
    @DisplayName("CA16 (RF-ASS-03, RN-ASS-10, RN-LGP-09): cancelar exige a palavra e o token; vale até o fim do ciclo, sem nova fatura, vira Cancelada e depois Encerrada, e devolve a data de exportação, que a assinatura vê enquanto Cancelada e perde ao Encerrar")
    void cancellation() {
        var t = opened();
        var who = coordinator(t);
        paid(t, who, 0);
        assertThatThrownBy(() -> cancel.cancel(who, "talvez", reauth(who), null)).isInstanceOf(ApiValidationException.class);
        assertThatThrownBy(() -> cancel.cancel(who, "cancelar", null, null)).isInstanceOf(IdentityException.class);
        assertThat(status(t)).isEqualTo("ACTIVE");
        var done = cancel.cancel(who, " cancelar ", reauth(who), "127.0.0.1");
        assertThat(done.accessUntil()).isEqualTo(LocalDate.parse("2026-07-15"));
        assertThat(done.exportUntil()).isEqualTo(LocalDate.parse("2026-08-14"));
        assertThat(status(t)).isEqualTo("CANCEL_SCHEDULED");
        assertThatThrownBy(() -> cancel.cancel(who, "CANCELAR", reauth(who), null)).isInstanceOf(RuntimeException.class);
        runOn("2026-07-14");
        assertThat(status(t)).isEqualTo("CANCEL_SCHEDULED");
        runOn("2026-07-15");
        assertThat(status(t)).isEqualTo("CANCELED");
        assertThat(subs.view(who).exportUntil()).isEqualTo(LocalDate.parse("2026-08-14"));
        assertThat(count("select count(*) from subscription_invoice where organization_id = ?", t.orgId())).isEqualTo(1);
        runOn("2026-08-14");
        assertThat(status(t)).isEqualTo("CLOSED");
        assertThat(subs.view(who).exportUntil()).isNull();
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'subscription.cancel_requested'", t.orgId())).isEqualTo(1);
        assertThat(count("select count(*) from account_link where organization_id = ?", t.orgId())).isEqualTo(1);
    }

    @Test
    @DisplayName("CA16: o Administrador não cancela")
    void cancelNeedsCoordinator() {
        var t = opened();
        var admin = member(t, br.com.ctcore.identity.Role.ADMINISTRATOR);
        assertThatThrownBy(() -> cancel.cancel(admin, "CANCELAR", reauth(admin), null)).isInstanceOf(org.springframework.security.access.AccessDeniedException.class);
        assertThat(status(t)).isEqualTo("AWAITING_PAYMENT");
    }

    @Test
    @DisplayName("CA18 (RN-ASS-13, D7): a cortesia de 30 dias leva a Cortesia, adia a próxima fatura, soma 30 dias na fatura aberta e avisa 7 e 1 dia antes do fim")
    void courtesy() {
        var t = opened();
        var who = coordinator(t);
        paid(t, who, 0);
        assertThat(courtesies.grant(t.orgId(), 30, PANEL)).isEqualTo(LocalDate.parse("2026-08-14"));
        assertThat(status(t)).isEqualTo("COURTESY");
        runOn("2026-07-15");
        assertThat(count("select count(*) from subscription_invoice where organization_id = ?", t.orgId())).isEqualTo(1);
        runOn("2026-08-06");
        assertThat(notices(t, "SUBSCRIPTION_COURTESY_ENDING")).isZero();
        runOn("2026-08-07");
        runOn("2026-08-13");
        runOn("2026-08-13");
        assertThat(notices(t, "SUBSCRIPTION_COURTESY_ENDING")).isEqualTo(2);
        runOn("2026-08-14");
        assertThat(count("select count(*) from subscription_invoice where organization_id = ?", t.orgId())).isEqualTo(2);
        assertThat(status(t)).isEqualTo("ACTIVE");
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'subscription.courtesy_granted' and actor_type = 'PLATFORM_OWNER'", t.orgId())).isEqualTo(1);

        clock.day("2026-06-15");
        var open = opened();
        courtesies.grant(open.orgId(), 30, PANEL);
        assertThat(adminJdbc().queryForObject("select due_date from subscription_invoice where id = ?", LocalDate.class, invoice(open, 0))).isEqualTo(LocalDate.parse("2026-07-25"));
        assertThat(status(open)).isEqualTo("COURTESY");
        assertThatThrownBy(() -> courtesies.grant(open.orgId(), 0, PANEL)).isInstanceOf(ApiValidationException.class);
        assertThatThrownBy(() -> courtesies.grant(tenant().orgId(), 5, PANEL)).isInstanceOf(ApiStatusException.class);
    }

    @Test
    @DisplayName("CA17 (RN-ASS-11, D4): reembolso até 7 dias do primeiro pagamento, uma vez por documento; fatura vira REFUNDED e a assinatura Cancelada; 8 dias ou documento repetido, recusa")
    void refund() {
        var t = opened();
        var again = opened();
        var late = opened();
        for (var org : List.of(t, again, late)) adminJdbc().update("update organization set holder_document = '11222333000181' where id = ?", org.orgId());
        paid(t, coordinator(t), 0);
        paid(again, coordinator(again), 0);
        paid(late, coordinator(late), 0);
        clock.day("2026-06-23");
        assertThatThrownBy(() -> refunds.register(late.orgId(), PANEL)).isInstanceOf(ApiStatusException.class);
        clock.day("2026-06-22");
        adminJdbc().update("update organization set billing_email = 'Fatura@Exemplo.test' where id = ?", t.orgId());
        adminJdbc().update("update account set phone = '(21) 99999-0000' where id in (select account_id from account_link where organization_id = ? and role = 'COORDINATOR')", t.orgId());
        refunds.register(t.orgId(), PANEL);
        assertThat(adminJdbc().queryForObject("select status from subscription_invoice where id = ?", String.class, invoice(t, 0))).isEqualTo("REFUNDED");
        assertThat(status(t)).isEqualTo("CANCELED");
        assertThat(count("select count(*) from subscription_refund where organization_id = ?", t.orgId())).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select holder_document_hash from subscription_refund where organization_id = ?", String.class, t.orgId())).doesNotContain("11222333000181");
        // #135 (RN-PNL-05): telefone do Coordenador e e-mail de cobrança, só como hash.
        var hashes = adminJdbc().queryForMap("select phone_hash, payer_hash from subscription_refund where organization_id = ?", t.orgId());
        assertThat(hashes.get("phone_hash")).isEqualTo(br.com.ctcore.identity.Codes.hash("21999990000"));
        assertThat(hashes.get("payer_hash")).isEqualTo(br.com.ctcore.identity.Codes.hash("fatura@exemplo.test"));
        assertThatThrownBy(() -> refunds.register(again.orgId(), PANEL)).isInstanceOf(ApiStatusException.class);
        assertThat(status(again)).isEqualTo("ACTIVE");
        assertThatThrownBy(() -> refunds.register(opened().orgId(), PANEL)).isInstanceOf(ApiStatusException.class);
    }

    @Test
    @DisplayName("CA9 (RN-ASS-06, 08): o provedor que falha recusa o pagamento com PAYMENT_UNAVAILABLE e deixa a fatura em aberto")
    void gatewayFailure() {
        var t = opened();
        var who = coordinator(t);
        PaymentGateway down = mock(PaymentGateway.class);
        when(down.isEnabled()).thenReturn(true);
        when(down.createCheckout(any(), anyString(), anyLong(), any(), any())).thenThrow(new IllegalStateException("fora do ar"));
        var broken = new InvoicePayments(jdbc, tx, permissions, subs, down, provider, audit, clock);
        UUID id = invoice(t, 0);
        assertThatThrownBy(() -> broken.pay(who, id, "k", null)).isInstanceOf(ApiStatusException.class);
        assertThat(adminJdbc().queryForObject("select status from subscription_invoice where id = ?", String.class, id)).isEqualTo("OPEN");
    }

    @Test
    @DisplayName("D5: a falha de uma organização não impede as demais; a tarefa agendada roda a mesma passada")
    void jobIsolatesFailures() {
        var bad = opened();
        var good = opened();
        coordinator(good);
        clock.day("2026-06-26");
        var failing = spy(subs);
        doThrow(new IllegalStateException("x")).when(failing).load(bad.orgId(), true);
        new SubscriptionDailyJob(tx, jdbc, failing, pay, new SubscriptionNotices(notifications), clock).run();
        assertThat(status(good)).isEqualTo("OVERDUE");
        assertThat(status(bad)).isEqualTo("AWAITING_PAYMENT");
    }

    @Test
    @DisplayName("D5: o aviso de mudança tem rótulo para cada situação")
    void statusLabels() {
        var t = opened();
        coordinator(t);
        for (var s : SubscriptionSituation.values()) new SubscriptionNotices(notifications).statusChange(t.orgId(), s, LocalDate.parse("2026-06-16"));
        assertThat(notices(t, "SUBSCRIPTION_STATUS_CHANGE")).isEqualTo(SubscriptionSituation.values().length);
    }

    @Test
    @DisplayName("RN-ASS-24: a previsão do Coordenador traz o desconto aplicado")
    void viewShowsDiscount() {
        var t = opened();
        discounts.grant(t.orgId(), new Discounts.Spec(Discounts.Kind.PERCENT, 10, 3, "PANEL", null), PANEL);
        assertThat(subs.view(coordinator(t)).discount()).isEqualTo(new Subscriptions.DiscountView("PERCENT", 10, 3));
    }

    @Test
    @DisplayName("CA22 (D3): a tarefa só processa organizações com assinatura")
    void jobSkipsOrganizationsWithoutSubscription() {
        var withSubscription = opened();
        var without = tenant();
        assertThat(job.runOnce()).isEqualTo(1);
        assertThat(count("select count(*) from subscription where organization_id = ?", without.orgId())).isZero();
        assertThat(withSubscription).isNotNull();
    }

    private Object of(UUID invoice, String column) {
        return adminJdbc().queryForObject("select " + column + "::text from subscription_invoice where id = ?", String.class, invoice);
    }

    private void refreshAgain(Tenant t) {
        Scope.run(tx, t.orgId(), () -> subs.refresh(t.orgId(), PANEL, null));
    }

    @Test
    @DisplayName("Issue 1190 CA7 (RN-ASS-26): quem paga depois de suspenso volta com um ciclo novo, que começa nesse dia, e uma fatura só, criada na hora; os meses sem acesso não são cobrados")
    void restartsAfterSuspension() {
        var who = new AccountPrincipal[1];
        var t = owingSinceJuly(who, "2026-08-25");
        assertThat(status(t)).isEqualTo("SUSPENDED");
        clock.day("2026-10-10");
        paid(t, who[0], 1);
        assertThat(status(t)).isEqualTo("ACTIVE");
        assertThat(cycle(t)).isEqualTo("2026-10-10 2026-11-10 10");
        assertThat(invoices(t)).isEqualTo(3);
        UUID fresh = invoice(t, 2);
        assertThat(of(fresh, "status")).isEqualTo("OPEN");
        assertThat(of(fresh, "cycle_start")).isEqualTo("2026-10-10");
        assertThat(of(fresh, "cycle_end")).isEqualTo("2026-11-10");
        assertThat(of(fresh, "due_date")).isEqualTo("2026-10-20");
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'subscription.invoice_generated' and entity_id = ? and actor_type = 'SYSTEM'", t.orgId(), fresh.toString()))
                .isEqualTo(1);
        refreshAgain(t); // de novo no mesmo dia: nada recomeça
        for (String day : List.of("2026-10-10", "2026-10-11", "2026-10-12")) on(day);
        assertThat(invoices(t)).isEqualTo(3);
        assertThat(cycle(t)).isEqualTo("2026-10-10 2026-11-10 10");
        paid(t, who[0], 2);
        on("2026-11-10");
        assertThat(cycle(t)).isEqualTo("2026-11-10 2026-12-10 10");
        assertThat(invoices(t)).isEqualTo(4);
    }

    @Test
    @DisplayName("Issue 1190 CA8 (RN-ASS-26): em Somente leitura o ciclo não muda e o mês seguinte é cobrado normalmente, uma vez")
    void readOnlyKeepsTheCycle() {
        var who = new AccountPrincipal[1];
        var t = owingSinceJuly(who, "2026-08-20");
        assertThat(status(t)).isEqualTo("READ_ONLY");
        paid(t, who[0], 1);
        assertThat(cycle(t)).isEqualTo("2026-07-15 2026-08-15 15");
        assertThat(invoices(t)).isEqualTo(2);
        on("2026-08-21");
        on("2026-08-22");
        assertThat(invoices(t)).isEqualTo(3);
        assertThat(cycle(t)).isEqualTo("2026-08-15 2026-09-15 15");
        assertThat(of(invoice(t, 2), "cycle_start")).isEqualTo("2026-08-15");
    }

    @Test
    @DisplayName("Issue 1190 CA9 (RN-ASS-26): quem volta de Cancelada por dívida recomeça do mesmo jeito")
    void restartsAfterCancellationByDebt() {
        var who = new AccountPrincipal[1];
        var t = owingSinceJuly(who, "2026-11-23");
        assertThat(status(t)).isEqualTo("CANCELED");
        clock.day("2026-12-01");
        paid(t, who[0], 1);
        assertThat(status(t)).isEqualTo("ACTIVE");
        assertThat(cycle(t)).isEqualTo("2026-12-01 2027-01-01 1");
        assertThat(invoices(t)).isEqualTo(3);
        assertThat(of(invoice(t, 2), "due_date")).isEqualTo("2026-12-11");
        on("2026-12-02");
        assertThat(invoices(t)).isEqualTo(3);
    }

    @Test
    @DisplayName("Issue 1190 CA11 (RN-ASS-22, 24, 26): a fatura do recomeço cobra o maior número de vagas desde o início do último ciclo e gasta um só ciclo do desconto")
    void restartUsesPeakAndOneDiscountCycle() {
        var who = new AccountPrincipal[1];
        var t = owingSinceJuly(who, "2026-08-25");
        seatsAt(t, 3, "2026-07-01T12:00:00Z"); // ciclo anterior: não conta
        seatsAt(t, 1, "2026-07-10T12:00:00Z");
        seatsAt(t, 2, "2026-08-18T12:00:00Z"); // depois do fim do ciclo, antes de suspender
        seatsAt(t, 0, "2026-08-20T12:00:00Z");
        UUID discount = discounts.grant(t.orgId(), new Discounts.Spec(Discounts.Kind.PERCENT, 10, 3, "PANEL", null), PANEL);
        clock.day("2026-10-10");
        paid(t, who[0], 1);
        assertThat(of(invoice(t, 2), "seats")).isEqualTo("2");
        assertThat(of(invoice(t, 2), "total_cents")).isEqualTo("22500");
        assertThat(adminJdbc().queryForObject("select cycles_used from subscription_discount where id = ?", Integer.class, discount)).isEqualTo(1);
    }

    @Test
    @DisplayName("Issue 1190 CA11 (RN-ASS-24, 26): com desconto de 100% a fatura do recomeço nasce paga, a assinatura fica Ativa e nada entra em laço")
    void freeRestart() {
        var who = new AccountPrincipal[1];
        var t = owingSinceJuly(who, "2026-08-25");
        UUID discount = discounts.grant(t.orgId(), new Discounts.Spec(Discounts.Kind.PERCENT, 100, 5, "PANEL", null), PANEL);
        clock.day("2026-10-10");
        paid(t, who[0], 1);
        assertThat(invoices(t)).isEqualTo(3);
        assertThat(of(invoice(t, 2), "status")).isEqualTo("PAID");
        assertThat(of(invoice(t, 2), "total_cents")).isEqualTo("0");
        assertThat(status(t)).isEqualTo("ACTIVE");
        refreshAgain(t);
        on("2026-10-10");
        on("2026-10-11");
        assertThat(invoices(t)).isEqualTo(3);
        assertThat(cycle(t)).isEqualTo("2026-10-10 2026-11-10 10");
        assertThat(adminJdbc().queryForObject("select cycles_used from subscription_discount where id = ?", Integer.class, discount)).isEqualTo(1);
        assertThat(count("select count(*) from audit_log where organization_id = ? and action = 'subscription.status_changed' and after_data ->> 'status' = 'ACTIVE'", t.orgId())).isEqualTo(2); // a primeira ativação e a volta
        assertThat(events).hasSize(1);
    }

    @Test
    @DisplayName("Issue 1190 CA13 (RN-ASS-13, 26): cortesia dada a uma academia Suspensa e fatura paga antes do fim dela: não recomeça; a próxima fatura nasce no fim da cortesia")
    void courtesyInsteadOfRestart() {
        var who = new AccountPrincipal[1];
        var t = owingSinceJuly(who, "2026-08-25");
        clock.day("2026-10-01");
        assertThat(courtesies.grant(t.orgId(), 15, PANEL)).isEqualTo(LocalDate.parse("2026-10-16"));
        assertThat(status(t)).isEqualTo("SUSPENDED");
        clock.day("2026-10-10");
        paid(t, who[0], 1);
        assertThat(status(t)).isEqualTo("COURTESY");
        on("2026-10-15");
        assertThat(invoices(t)).isEqualTo(2);
        on("2026-10-16");
        assertThat(invoices(t)).isEqualTo(3);
        assertThat(cycle(t)).isEqualTo("2026-10-16 2026-11-16 16");
    }

    private Tenant withFreeFirstInvoice(String document) {
        var t = tenant();
        subs.open(t.orgId(), new Discounts.Spec(Discounts.Kind.PERCENT, 100, 1, "COUPON", null));
        adminJdbc().update("update organization set holder_document = ? where id = ?", document, t.orgId());
        return t;
    }

    @Test
    @DisplayName("Issue 1190 CA14 (RN-ASS-11): com a primeira fatura zerada pelo cupom, os 7 dias contam da primeira paga em dinheiro, e é ela que é reembolsada")
    void refundCountsFromTheFirstMoney() {
        var t = withFreeFirstInvoice("11222333000181");
        var late = withFreeFirstInvoice("11444777000161");
        on("2026-07-15");
        clock.day("2026-07-16");
        paid(t, coordinator(t), 1);
        paid(late, coordinator(late), 1);
        clock.day("2026-07-23");
        refunds.register(t.orgId(), PANEL);
        assertThat(of(invoice(t, 0), "status")).isEqualTo("PAID");
        assertThat(of(invoice(t, 1), "status")).isEqualTo("REFUNDED");
        assertThat(of(invoice(t, 1), "total_cents")).isEqualTo("15000");
        assertThat(adminJdbc().queryForObject("select invoice_id from subscription_refund where organization_id = ?", UUID.class, t.orgId())).isEqualTo(invoice(t, 1));
        clock.day("2026-07-24");
        assertThatThrownBy(() -> refunds.register(late.orgId(), PANEL)).isInstanceOf(ApiStatusException.class);
        assertThat(of(invoice(late, 1), "status")).isEqualTo("PAID");
    }

    @Test
    @DisplayName("Issue 1190 CA15 (RN-ASS-11): só com fatura de R$ 0,00 paga não há o que reembolsar: 409, e fatura, situação e documento não mudam")
    void freeInvoiceIsNotRefundable() {
        var t = withFreeFirstInvoice("11222333000181");
        assertThatThrownBy(() -> refunds.register(t.orgId(), PANEL)).isInstanceOfSatisfying(ApiStatusException.class,
                e -> assertThat(e.code).isEqualTo(br.com.ctcore.api.error.ErrorCode.CONFLICT));
        assertThat(of(invoice(t, 0), "status")).isEqualTo("PAID");
        assertThat(status(t)).isEqualTo("ACTIVE");
        assertThat(count("select count(*) from subscription_refund where organization_id = ?", t.orgId())).isZero();
    }
}
