package br.com.ctcore.student;

import br.com.ctcore.audit.AuditService;
import br.com.ctcore.deactivation.OverdueBlockJob;
import br.com.ctcore.deactivation.SituationNotice;
import br.com.ctcore.isolation.OrganizationTransactions;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/** Apoio do bloqueio e da reativação (issue 111): unidade conectada, prazo padrão de 30 dias e a tarefa com o relógio no instante dado. */
abstract class BlockBase extends SituationBase {
    /** Vencimento cuja data de bloqueio (mais 30 dias) é hoje. */
    static final LocalDate DUE_TO_BLOCK = TODAY.minusDays(30);
    static final String NOW = "2026-12-16T15:00:00Z";

    @Autowired OrganizationTransactions transactions;
    @Autowired JdbcClient jdbc;
    @Autowired br.com.ctcore.subscription.OrganizationsInService organizations;
    @Autowired AuditService audit;
    @Autowired SituationNotice notice;
    @Autowired br.com.ctcore.deactivation.UnpaidAlerts alerts;
    @Autowired br.com.ctcore.billing.BlockedCharges blockedCharges;
    @Autowired br.com.ctcore.integration.PaymentGateway gateway;
    @Autowired br.com.ctcore.payment.PaymentNotices notices;

    /** Quem está na página do provedor aprova o link da cobrança, e o aviso chega. */
    void approveOnPage(UUID charge) {
        String link = adminJdbc().queryForObject("select a.provider_id from payment_attempt a join payment_attempt_charge c on c.attempt_id = a.id where c.charge_id = ?",
                String.class, charge);
        var sim = (br.com.ctcore.integration.simulated.SimulatedPaymentGateway) org.springframework.test.util.AopTestUtils.getUltimateTargetObject(gateway);
        var paid = sim.pay(link, br.com.ctcore.integration.PaymentMethod.CREDIT_CARD, br.com.ctcore.integration.PaymentStatus.APPROVED);
        notices.receive(paid.id(), sim.accountOf(paid.id()).orElse(null));
    }

    int block(String instant) {
        return new OverdueBlockJob(transactions, jdbc, organizations, audit, notice, alerts, blockedCharges, Clock.fixed(Instant.parse(instant), ZoneOffset.UTC)).runOnce();
    }

    Tenant connected() {
        Tenant t = tenant();
        br.com.ctcore.db.AccountFixtures.connect(t.unitId(), "acct-test");
        br.com.ctcore.db.OverdueBlockFixtures.on(t.orgId());
        adminJdbc().update("update unit_settings set pix_key = '+5511987654321' where unit_id = ?", t.unitId());
        return t;
    }

    UUID adult(Tenant t, String email) {
        UUID id = student(t, "Aluno " + email, "1990-01-01", null);
        adminJdbc().update("update student set email = ? where id = ?", email, id);
        return id;
    }

    String situation(UUID row) {
        return adminJdbc().queryForObject("select status from enrollment_modality where id = ?", String.class, row);
    }

    int mails(String template, String to) {
        return adminJdbc().queryForObject("select count(*) from email_message where template = ? and to_email = ?", Integer.class, template, to);
    }
}
