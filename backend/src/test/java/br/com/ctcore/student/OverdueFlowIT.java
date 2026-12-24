package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.ReminderJob;
import br.com.ctcore.identity.Role;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;

/** Fluxo crítico "Atraso até o bloqueio e reativação pelo pagamento" (issue 111). */
@Import(PortalClock.class)
class OverdueFlowIT extends BlockBase {
    @Autowired ReminderJob reminders;

    @Test
    @DisplayName("CA9: atraso, aviso 5 dias antes, bloqueio no dia, pagamento pelo portal e Ativo de novo")
    void overdueToReactivation() throws Exception {
        Tenant t = connected();
        UUID account = account("fluxo@portal.example");
        UUID s = adult(t, "fluxo@aluno.example");
        adminJdbc().update("update student set account_id = ? where id = ?", account, s);
        accepted(t, s, account);
        UUID row = setup(t, s, 0).row();
        UUID charge = charge(t, s, row, TODAY.minusDays(25));
        adminJdbc().update("update charge set notified_at = ?::timestamptz where id = ?", NOW, charge);

        reminders.runOnce();
        assertThat(mails("BLOCK_WARNING", "fluxo@aluno.example")).isEqualTo(1);
        assertThat(block("2026-12-20T15:00:00Z")).isZero();
        assertThat(block("2026-12-21T12:00:00Z")).isEqualTo(1);
        assertThat(situation(row)).isEqualTo("BLOCKED_OVERDUE");

        assertThat(send(portal(t, account, Role.STUDENT), "POST", "/portal/payments", "{\"id\":\"" + UUID.randomUUID() + "\",\"chargeIds\":[\"" + charge
                + "\"],\"method\":\"CREDIT_CARD\",\"cardToken\":\"sim-card-4242-00000000-0000-4000-8000-000000000001\"}")).isEqualTo(201);
        assertThat(situation(row)).isEqualTo("ACTIVE");
    }
}
