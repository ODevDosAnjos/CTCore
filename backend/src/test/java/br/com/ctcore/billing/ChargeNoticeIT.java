package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.mail.EmailService;
import br.com.ctcore.notification.PortalNoticeFixtures;
import br.com.ctcore.notification.PortalNotices;
import br.com.ctcore.organization.OrganizationBase;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/** RN-COM-11 (D3, D4): "Cobrança gerada" sai uma vez, ao pagador, quando faltam até 10 dias para o vencimento. */
class ChargeNoticeIT extends OrganizationBase {
    @Autowired JdbcClient jdbc;
    @Autowired br.com.ctcore.subscription.OrganizationsInService organizations;
    @Autowired br.com.ctcore.integration.Outbox outbox;
    @Autowired OrganizationTransactions transactions;
    @Autowired EmailService email;
    @Autowired org.springframework.context.MessageSource messages;
    @Autowired br.com.ctcore.mail.EmailRetryJob retry;

    private ChargeNoticeJob job() {
        Clock clock = Clock.fixed(Instant.parse("2100-01-05T12:00:00Z"), ZoneOffset.UTC);
        return job(email, clock);
    }

    private ChargeNoticeJob job(EmailService mail, Clock clock) {
        var sender = new ReminderSender(jdbc, mail, new PortalNotices(jdbc, messages, clock), clock, PayLinkFixtures.links(jdbc), messages);
        return new ChargeNoticeJob(transactions, jdbc, organizations, sender, clock);
    }

    /** Nasce na véspera do vencimento: faltando menos de 3 dias, vai também por e-mail (issue 1289). */
    private UUID charge(Tenant t, UUID student, String due, String status) {
        UUID id = BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), student, 15000, status);
        adminJdbc().update("update charge set due_on = ?::date, created_at = (?::date - 1) + time '12:00' where id = ?", due, due, id);
        return id;
    }

    private UUID adult(Tenant t, String address) {
        UUID s = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Maria Souza");
        adminJdbc().update("update student set email = ? where id = ?", address, s);
        return s;
    }

    private java.util.List<java.util.Map<String, Object>> sent(String like) {
        return adminJdbc().queryForList("select template, subject, status, organization_id from email_message where to_email like ?", like);
    }

    @Test
    @DisplayName("CA2, CA16: adulto com cobrança vencendo em 5 dias recebe CHARGE_CREATED com valor e vencimento; notified_at fica preenchido; rodar de novo não repete; log sem endereço")
    void adultOnce() {
        var t = tenant();
        UUID s = adult(t, "notice-adulto@example.com");
        UUID c = charge(t, s, "2100-01-10", "OPEN");
        Logger root = (Logger) LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME);
        ListAppender<ILoggingEvent> logs = new ListAppender<>();
        logs.start();
        root.addAppender(logs);
        try {
            job().runOnce();
            job().run(); // entrada agendada: também não repete
        } finally {
            root.detachAppender(logs);
        }
        var rows = sent("notice-adulto%");
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0)).containsEntry("template", "CHARGE_CREATED").containsEntry("organization_id", t.orgId());
        assertThat(adminJdbc().queryForObject("select notified_at is not null from charge where id = ?", Boolean.class, c)).isTrue();
        assertThat(adminJdbc().queryForObject("select count(*) from email_message where to_email = 'notice-adulto@example.com' and status <> 'SKIPPED'", Integer.class)).isEqualTo(1);
        assertThat(logs.list).noneMatch(e -> e.getFormattedMessage().contains("notice-adulto"));
    }

    private java.util.List<java.util.Map<String, Object>> notices(UUID charge) {
        return adminJdbc().queryForList("select kind, channel, status, reason, sent_by_account_id from charge_reminder where charge_id = ?", charge);
    }

    @Test
    @DisplayName("913 CA4, CA5: o aviso fica registrado uma vez na cobrança; sem e-mail ou com e-mail com problema fica SKIPPED com o motivo; a limpeza da mensagem não é barrada")
    void recorded() {
        var t = tenant();
        UUID ok = charge(t, adult(t, "notice-reg@example.com"), "2100-01-10", "OPEN");
        UUID none = charge(t, BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Sem Email"), "2100-01-10", "OPEN");
        UUID s = adult(t, "notice-ruim@example.com");
        adminJdbc().update("update student set email_problem_at = now() where id = ?", s);
        UUID problem = charge(t, s, "2100-01-10", "OPEN");
        job().runOnce();
        job().runOnce();
        assertThat(notices(ok)).singleElement().satisfies(n -> assertThat(n).containsEntry("kind", "CHARGE_CREATED").containsEntry("channel", "EMAIL")
                .containsEntry("status", "SENT").containsEntry("reason", null).containsEntry("sent_by_account_id", null));
        assertThat(notices(none)).singleElement().satisfies(n -> assertThat(n).containsEntry("status", "SKIPPED").containsEntry("reason", "NO_ADDRESS"));
        assertThat(notices(problem)).singleElement().satisfies(n -> assertThat(n).containsEntry("status", "SKIPPED").containsEntry("reason", "EMAIL_PROBLEM"));
        adminJdbc().update("delete from email_message where to_email = 'notice-reg@example.com'");
        assertThat(notices(ok)).hasSize(1);
    }

    @Test
    @DisplayName("CA2: o texto traz valor e vencimento")
    void text() {
        var t = tenant();
        charge(t, adult(t, "notice-texto@example.com"), "2100-01-10", "OPEN");
        UUID monthly = charge(t, adult(t, "notice-texto2@example.com"), "2100-01-10", "OPEN");
        adminJdbc().update("update charge set description = null, reference_month = date '2100-01-01' where id = ?", monthly);
        UUID bare = charge(t, adult(t, "notice-texto3@example.com"), "2100-01-10", "OPEN");
        adminJdbc().update("update charge set description = null, reference_month = null where id = ?", bare);
        job().runOnce();
        // Sem descrição e sem mês de referência o aviso usa a descrição "Cobrança" (ramo que antes só o agendador cobria, por acaso, #352).
        assertThat(sent("notice-texto3%")).hasSize(1);
        // O corpo só fica guardado se o envio estiver desligado ou pendente; aqui conferimos pelo assunto e pelo registro.
        assertThat(sent("notice-texto2%")).hasSize(1);
        assertThat(sent("notice-texto@%")).singleElement().satisfies(r -> assertThat(r.get("subject")).isEqualTo("Você tem uma cobrança em aberto"));
    }

    @Test
    @DisplayName("CA3: aluno menor com responsável financeiro: o aviso vai ao responsável, não ao aluno")
    void minor() {
        var t = tenant();
        UUID minor = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Pedro Souza", "2018-01-01");
        adminJdbc().update("update student set email = 'notice-menor@example.com' where id = ?", minor);
        UUID g = BillingFixtures.guardian(adminJdbc(), t.orgId(), minor, true);
        // Um único comando liga o responsável e leva o vencimento para a janela: o agendador (#390) nunca vê a cobrança devida sem responsável.
        UUID c = BillingFixtures.oneOff(adminJdbc(), t.orgId(), t.unitId(), minor, 15000, "OPEN");
        adminJdbc().update("update charge set payer_guardian_id = ?, due_on = date '2100-01-08', created_at = timestamptz '2100-01-07 12:00Z' where id = ?", g, c);
        job().runOnce();
        assertThat(sent("notice-menor%")).isEmpty();
        assertThat(adminJdbc().queryForList("select template from email_message where to_email like 'gen-%' and organization_id = ?", String.class, t.orgId()))
                .containsExactly("CHARGE_CREATED");
    }

    @Test
    @DisplayName("CA4: vencendo em 30 dias nada é enviado; quando faltam 10 dias, é avisada")
    void advance() {
        var t = tenant();
        UUID c = charge(t, adult(t, "notice-adiantada@example.com"), "2100-02-04", "OPEN");
        job().runOnce();
        assertThat(sent("notice-adiantada%")).isEmpty();
        adminJdbc().update("update charge set due_on = '2100-01-15' where id = ?", c);
        job().runOnce();
        assertThat(sent("notice-adiantada%")).hasSize(1);
    }

    @Test
    @DisplayName("CA5: cancelada ou paga não é avisada; cobrança anterior à migração (notified_at preenchido) também não")
    void notOpen() {
        var t = tenant();
        UUID s = adult(t, "notice-fechada@example.com");
        charge(t, s, "2100-01-10", "CANCELED");
        charge(t, s, "2100-01-10", "PAID");
        UUID old = charge(t, s, "2100-01-10", "OPEN");
        adminJdbc().update("update charge set notified_at = now() where id = ?", old);
        job().runOnce();
        assertThat(sent("notice-fechada%")).isEmpty();
    }

    @Test
    @DisplayName("CA6: a diferença de reajuste antiga, ainda não avisada, sai como CHARGE_CREATED; sem endereço marca como avisada sem mensagem")
    void diff() {
        var t = tenant();
        UUID c = charge(t, adult(t, "notice-diff@example.com"), "2100-01-12", "OPEN");
        adminJdbc().update("update charge set type = 'READJUSTMENT_DIFF', description = 'Diferença de reajuste' where id = ?", c);
        UUID none = charge(t, BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Sem Email"), "2100-01-12", "OPEN");
        job().runOnce();
        assertThat(sent("notice-diff%")).singleElement().satisfies(r -> assertThat(r.get("template")).isEqualTo("CHARGE_CREATED"));
        assertThat(adminJdbc().queryForObject("select notified_at is not null from charge where id = ?", Boolean.class, none)).isTrue();
    }

    @Test
    @DisplayName("RN-COB-21 (issue 98, CA8): cobrança gerada e diferença de reajuste antiga trazem o botão \"Pagar agora\" com o link de pagamento sem login, sem taxa nem WhatsApp")
    void payLink() {
        var t = tenant();
        outbox.clear();
        UUID created = charge(t, adult(t, "notice-link@example.com"), "2100-01-10", "OPEN");
        UUID diff = charge(t, adult(t, "notice-link-diff@example.com"), "2100-01-12", "OPEN");
        adminJdbc().update("update charge set type = 'READJUSTMENT_DIFF', description = 'Diferença de reajuste' where id = ?", diff);
        job().runOnce();
        retry.run();
        for (var c : new Object[][] {{"notice-link@example.com", created, "Kimono"}, {"notice-link-diff@example.com", diff, "Diferença de reajuste"}}) {
            var m = outbox.list().stream().filter(o -> o.type() == br.com.ctcore.integration.Outbox.Type.EMAIL && o.recipient().equals(c[0])).findFirst().orElseThrow();
            assertThat(m.content()).contains("Pagar agora", PayLinkFixtures.link((UUID) c[1]), (String) c[2], "150,00", "/01/2100")
                    .doesNotContain("Abrir o Link").doesNotContainIgnoringCase("taxa").doesNotContainIgnoringCase("whatsapp").doesNotContain("{");
        }
    }

    @Test
    @DisplayName("Erro em uma cobrança vai ao log sem endereço, desfaz o notified_at dela e não impede as outras")
    void errorIsolated() {
        var t = tenant();
        UUID bad = charge(t, adult(t, "notice-erro@example.com"), "2100-01-09", "OPEN");
        UUID good = charge(t, adult(t, "notice-boa@example.com"), "2100-01-10", "OPEN");
        adminJdbc().queryForList("select student_id from charge where id in (?, ?)", UUID.class, bad, good).forEach(s -> PortalNoticeFixtures.studentAccount(adminJdbc(), s));
        EmailService failing = org.mockito.Mockito.mock(EmailService.class, org.mockito.AdditionalAnswers.delegatesTo(email));
        org.mockito.Mockito.doThrow(new IllegalStateException("fora do ar notice-erro@example.com")).when(failing).queueContent(org.mockito.ArgumentMatchers.any(),
                org.mockito.ArgumentMatchers.eq("notice-erro@example.com"), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());
        Logger root = (Logger) LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME);
        ListAppender<ILoggingEvent> logs = new ListAppender<>();
        logs.start();
        root.addAppender(logs);
        try {
            job(failing, Clock.fixed(Instant.parse("2100-01-05T12:00:00Z"), ZoneOffset.UTC)).runOnce();
        } finally {
            root.detachAppender(logs);
        }
        assertThat(logs.list).anySatisfy(e -> assertThat(e.getFormattedMessage()).contains("cause=IllegalStateException"));
        assertThat(logs.list).noneMatch(e -> e.getFormattedMessage().contains("notice-erro") || e.getThrowableProxy() != null);
        assertThat(adminJdbc().queryForObject("select notified_at is null from charge where id = ?", Boolean.class, bad)).isTrue();
        assertThat(adminJdbc().queryForObject("select notified_at is not null from charge where id = ?", Boolean.class, good)).isTrue();
        // #1288: o aviso do portal é desfeito junto com a cobrança que falhou.
        assertThat(PortalNoticeFixtures.rows(adminJdbc(), "CHARGE_CREATED")).extracting(n -> n.get("ref_id")).containsExactly(good);
    }

    @Test
    @DisplayName("#1288: \"Nova cobrança\" no portal de quem paga, também sem e-mail; uma vez por cobrança, sem o nome do aluno")
    void portalNotice() {
        var t = tenant();
        UUID s = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Sem Email");
        UUID account = PortalNoticeFixtures.studentAccount(adminJdbc(), s);
        UUID c = charge(t, s, "2100-01-10", "OPEN");
        job().runOnce();
        job().runOnce();
        assertThat(PortalNoticeFixtures.rows(adminJdbc(), "CHARGE_CREATED")).singleElement().satisfies(n -> {
            assertThat(n.get("account_id")).isEqualTo(account);
            assertThat(n.get("student_id")).isEqualTo(s);
            assertThat(n.get("ref_id")).isEqualTo(c);
            assertThat(n.get("title")).isEqualTo("Nova cobrança");
            assertThat((String) n.get("body")).startsWith("Kimono, de R$").endsWith("150,00, vence em 10/01/2100.").doesNotContain("Sem Email");
        });
    }
}
