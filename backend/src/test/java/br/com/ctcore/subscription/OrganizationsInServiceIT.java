package br.com.ctcore.subscription;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.spy;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

/** RN-ASS-27 (issue 1190): quais organizações recebem as tarefas dos alunos. */
class OrganizationsInServiceIT extends SubscriptionBase {
    private boolean inService(Tenant t) {
        return new OrganizationsInService(jdbc, tx, subs, clock).ids().contains(t.orgId());
    }

    private Tenant with(String change) {
        Tenant t = opened();
        adminJdbc().update("update subscription set " + change + " where organization_id = ?", t.orgId());
        return t;
    }

    private Tenant owing(String due) {
        Tenant t = opened();
        adminJdbc().update("update subscription_invoice set due_date = ?::date where organization_id = ?", due, t.orgId());
        return t;
    }

    @Test
    @DisplayName("CA1: Suspensa, Cancelada e Encerrada ficam de fora mesmo com a coluna atrasada; as demais situações e a organização sem assinatura entram; sem unidade ativa, não")
    void situations() {
        var suspended = with("suspended_at = '2026-06-10T12:00:00Z'");
        var suspendedByDebt = owing("2026-05-15"); // 31 dias
        var canceled = with("canceled_at = '2026-06-15T12:00:00Z'");
        var closed = with("canceled_at = '2026-05-01T12:00:00Z'");
        for (Tenant t : new Tenant[] {suspended, suspendedByDebt, canceled, closed}) {
            assertThat(status(t)).isEqualTo("AWAITING_PAYMENT"); // a tarefa das 03:00 ainda não passou
            assertThat(inService(t)).isFalse();
        }
        var readOnly = owing("2026-05-16"); // 30 dias
        for (Tenant t : new Tenant[] {opened(), readOnly, owing("2026-06-12"), with("cancel_requested_at = now()"), with("activated_at = now()"),
                with("courtesy_until = '2026-07-15'"), tenant()}) {
            assertThat(inService(t)).isTrue();
        }
        var noUnit = tenant();
        adminJdbc().update("update unit set active = false where id = ?", noUnit.unitId());
        assertThat(inService(noUnit)).isFalse();
    }

    @Test
    @DisplayName("CA3: o cancelamento agendado vale até o fim do ciclo em Brasília: às 23:59 de 31/07 ainda em serviço, às 02:00 de 01/08 não, sem esperar a tarefa das 03:00")
    void cancelScheduledEndsWithTheCycle() {
        var t = with("cancel_requested_at = now(), activated_at = now(), status = 'CANCEL_SCHEDULED', cycle_end = '2026-08-01'");
        UUID first = invoice(t, 0);
        adminJdbc().update("update subscription_invoice set status = 'PAID', paid_at = now() where id = ?", first);
        clock.now = Instant.parse("2026-08-01T02:59:00Z");
        assertThat(inService(t)).isTrue();
        clock.now = Instant.parse("2026-08-01T05:00:00Z");
        assertThat(status(t)).isEqualTo("CANCEL_SCHEDULED");
        assertThat(inService(t)).isFalse();
    }

    @Test
    @DisplayName("A falha ao ler a assinatura de uma organização a deixa fora desta rodada, vai ao log só com o id e a classe do erro, e as outras seguem")
    void failureSkipsOnlyThatOrganization() {
        var before = opened();
        var bad = opened();
        var after = opened();
        var failing = spy(subs);
        doThrow(new IllegalStateException("detalhe interno")).when(failing).load(bad.orgId(), false);
        ListAppender<ILoggingEvent> logs = new ListAppender<>();
        logs.start();
        Logger logger = (Logger) LoggerFactory.getLogger(OrganizationsInService.class);
        logger.addAppender(logs);
        try {
            assertThat(new OrganizationsInService(jdbc, tx, failing, clock).ids()).contains(before.orgId(), after.orgId()).doesNotContain(bad.orgId());
        } finally {
            logger.detachAppender(logs);
        }
        assertThat(logs.list).singleElement().satisfies(e -> {
            assertThat(e.getFormattedMessage()).contains(bad.orgId().toString(), "IllegalStateException").doesNotContain("detalhe interno");
            assertThat(e.getThrowableProxy()).isNull();
        });
        assertThat(inService(bad)).isTrue(); // na rodada seguinte, sem a falha, volta
    }
}
