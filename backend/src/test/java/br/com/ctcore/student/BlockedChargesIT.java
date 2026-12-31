package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.MonthlyCharges;
import br.com.ctcore.billing.MonthlyGeneration;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.permission.Permissions;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;

/** RN-INA-05 (#1276, D1): o bloqueio cancela a mensalidade que ainda não começou. */
@Import(PortalClock.class)
class BlockedChargesIT extends ReturnBase {
    @Autowired Permissions permissions;
    @Autowired ScopedAudit scopedAudit;

    private String state(UUID charge) {
        return adminJdbc().queryForObject("select status || ' ' || coalesce(origin, '-') from charge where id = ?", String.class, charge);
    }

    private String next(UUID row) {
        return adminJdbc().queryForObject("select next_period_start::text || ' ' || next_due_on::text from enrollment_modality where id = ?", String.class, row);
    }

    private int generate(Tenant t) {
        var at = new MonthlyGeneration(jdbc, transactions, permissions, audit, scopedAudit, new MonthlyCharges(jdbc),
                Clock.fixed(Instant.parse(NOW), ZoneOffset.UTC));
        try (var ignored = OrganizationContext.open(ScopedAudit.system(t.orgId()))) {
            return transactions.execute(() -> at.runUnit(t.orgId(), t.unitId())).created();
        }
    }

    @Test
    @DisplayName("A tarefa cancela a que começa hoje ou depois, devolve as datas e deixa a começada, a paga e a em conferência")
    void jobCancelsTheOnesNotStarted() {
        Tenant t = connected();
        UUID s = adult(t, "tarefa@cancela.example");
        Debtor d = new Debtor(t, s, enrolled(t, s, 0, "ACTIVE"));
        UUID started = monthly(d, d.row(), "2026-11-16", "2026-12-16"); // vence há 30 dias: é o que bloqueia
        UUID today = monthly(d, d.row(), "2026-12-16", "2027-01-16");
        UUID paid = monthly(d, d.row(), "2027-01-16", "2027-02-16"), review = monthly(d, d.row(), "2027-02-16", "2027-03-16");
        adminJdbc().update("update charge set status = 'PAID' where id = ?", paid);
        adminJdbc().update("update charge set status = 'IN_REVIEW' where id = ?", review);
        adminJdbc().update("update enrollment_modality set next_period_start = date '2027-03-16', next_due_on = date '2027-03-16' where id = ?", d.row());

        assertThat(block(NOW)).isEqualTo(1);

        assertThat(state(today)).isEqualTo("CANCELED REPLACED");
        assertThat(state(started)).startsWith("OPEN");
        assertThat(state(paid)).startsWith("PAID");
        assertThat(state(review)).startsWith("IN_REVIEW");
        assertThat(next(d.row())).isEqualTo("2026-12-16 2026-12-16");
        assertThat(adminJdbc().queryForMap("select actor_type, reason_code from audit_log where action = 'charge.canceled' and entity_id = ?", today.toString()))
                .containsEntry("actor_type", "SYSTEM").containsEntry("reason_code", "STUDENT_BLOCKED");
    }

    @Test
    @DisplayName("Inativar cancela sem pedir a permissão de cancelar; reativada, a mensalidade nasce de novo")
    void inactivationCancelsAndGenerationRecreates() throws Exception {
        Tenant t = connected();
        UUID s = adult(t, "inativa@cancela.example");
        Debtor d = new Debtor(t, s, enrolled(t, s, 0, "ACTIVE"));
        adminJdbc().update("update enrollment set due_day = 20 where student_id = ?", s);
        UUID ahead = monthly(d, d.row(), "2026-12-20", "2027-01-20");
        adminJdbc().update("update charge set origin = 'GENERATION' where id = ?", ahead);
        adminJdbc().update("update enrollment_modality set next_period_start = date '2027-01-20', next_due_on = date '2027-01-20' where id = ?", d.row());
        AccountPrincipal coordinator = coordinator(t);

        assertThat(send(coordinator, "POST", "/students/" + s + "/block", "{\"modalityRowIds\":[\"" + d.row() + "\"],\"reason\":\"STUDENT_REQUEST\"}")).isEqualTo(200);

        assertThat(state(ahead)).isEqualTo("CANCELED REPLACED");
        assertThat(next(d.row())).isEqualTo("2026-12-20 2026-12-20");
        assertThat(adminJdbc().queryForObject("select actor_type from audit_log where action = 'charge.canceled' and entity_id = ?", String.class, ahead.toString()))
                .isEqualTo("ACCOUNT");
        assertThat(generate(t)).as("bloqueada não gera").isZero();

        adminJdbc().update("update enrollment_modality set blocked_at = blocked_at - interval '3 days' where id = ?", d.row());
        assertThat(send(coordinator, "POST", "/students/" + s + "/reactivation",
                "{\"modalityRowIds\":[\"" + d.row() + "\"],\"reason\":\"STUDENT_REQUEST\",\"totalCents\":0}")).isEqualTo(200);
        assertThat(born(s)).isEmpty();

        assertThat(generate(t)).isEqualTo(1);
        assertThat(adminJdbc().queryForList("select period_start::text from charge where student_id = ? and status = 'OPEN'", String.class, s))
                .isEqualTo(List.of("2026-12-20"));
    }
}
