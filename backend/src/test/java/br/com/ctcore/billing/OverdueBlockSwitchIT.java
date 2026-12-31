package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.db.AccountFixtures;
import br.com.ctcore.db.OverdueBlockFixtures;
import br.com.ctcore.deactivation.OverdueBlockFunction;
import br.com.ctcore.deactivation.OverdueBlockJob;
import br.com.ctcore.deactivation.SituationNotice;
import br.com.ctcore.deactivation.UnpaidAlerts;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.permission.Permissions;
import br.com.ctcore.subscription.AccessRestored;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/**
 * RN-INA-01, 03, 12 (#1275): the block for overdue is a function of the academy; nobody is blocked by surprise. Fixed clock: today is 2026-10-05, 9h in São
 * Paulo at {@code NOON}.
 */
class OverdueBlockSwitchIT extends ReminderBase {
    @Autowired AuditService audit;
    @Autowired ObjectMapper json;
    @Autowired Permissions permissions;
    @Autowired SituationNotice notice;
    @Autowired UnpaidAlerts alerts;
    @Autowired BlockedCharges blockedCharges;

    private OverdueBlockFunction function() {
        return new OverdueBlockFunction(jdbc, transactions, permissions, audit, Clock.fixed(Instant.parse(NOON), ZoneOffset.UTC));
    }

    private static String at(String day) {
        return day + "T12:00:00Z";
    }

    private int block(String day) {
        return new OverdueBlockJob(transactions, jdbc, organizations, audit, notice, alerts, blockedCharges, Clock.fixed(Instant.parse(at(day)), ZoneOffset.UTC)).runOnce();
    }

    private void switchOn(Tenant t) {
        OverdueBlockFixtures.on(t.orgId());
        transactions.provision(t.orgId(), () -> {
            function().switchedOn(t.orgId());
            return null;
        });
    }

    private Tenant connected() {
        Tenant t = tenant();
        AccountFixtures.connect(t.unitId(), "conta-sintetica");
        return t;
    }

    private UUID monthly(Tenant t, UUID student, String due) {
        UUID c = charge(t, student, due, "OPEN");
        BillingFixtures.monthly(adminJdbc(), c);
        return c;
    }

    private String floor(Tenant t) {
        return adminJdbc().queryForObject("select block_starts_on::text from organization_settings where organization_id = ?", String.class, t.orgId());
    }

    private List<String> announced(UUID charge) {
        return adminJdbc().queryForList("select block_on::text from charge_reminder where charge_id = ? and kind = 'BLOCK_WARNING' order by block_on", String.class,
                charge);
    }

    private AccountPrincipal staff(Tenant t, Role role) {
        AccountPrincipal p = who(t, role);
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", p.accountId(), p.accountId() + "@management.example");
        return p;
    }

    private void changeDays(Tenant t, AccountPrincipal who, int days) {
        try (var ignored = OrganizationContext.open(ScopedAudit.system(t.orgId()))) {
            function().changeDays(who, days, "127.0.0.1");
        }
    }

    @Test
    @DisplayName("Turning on: the first day to block is today + 6, the warning goes the next day and the block comes on the date it announced, not before")
    void switchingOnWarnsBeforeBlocking() {
        Tenant t = connected();
        UUID c = monthly(t, adult(t, "switch-on@example.com"), "2026-08-10");
        switchOn(t);

        assertThat(floor(t)).isEqualTo("2026-10-11");
        assertThat(block("2026-10-05")).isZero();
        job(NOON).runOnce();
        assertThat(announced(c)).isEmpty();
        job(at("2026-10-06")).runOnce();
        assertThat(announced(c)).containsExactly("2026-10-11");
        assertThat(block("2026-10-10")).isZero();
        assertThat(block("2026-10-11")).isEqualTo(1);
    }

    @Test
    @DisplayName("A held charge never blocks without a warning; the missed warning goes late and moves the date 5 days ahead")
    void noWarningNoBlockAndLateWarningMovesTheDate() {
        Tenant t = connected();
        UUID c = monthly(t, adult(t, "late-warning@example.com"), "2026-08-10");
        switchOn(t);

        assertThat(block("2026-10-11")).isZero();
        job(at("2026-10-08")).runOnce();
        assertThat(announced(c)).containsExactly("2026-10-13");
        assertThat(adminJdbc().queryForObject("select block_not_before::text from charge where id = ?", String.class, c)).isEqualTo("2026-10-13");
        assertThat(block("2026-10-12")).isZero();
        assertThat(block("2026-10-13")).isEqualTo(1);
    }

    @Test
    @DisplayName("A charge whose date is after the first day to block keeps its own date")
    void laterChargeKeepsItsDate() {
        Tenant t = connected();
        monthly(t, adult(t, "later@example.com"), "2026-09-20");
        switchOn(t);

        assertThat(block("2026-10-19")).isZero();
        assertThat(block("2026-10-20")).isEqualTo(1);
    }

    @Test
    @DisplayName("Changing the deadline with the block on gives the same protection and a warning for the new date; audited once; 14, 91 and the assistant refused")
    void changingTheDeadline() {
        Tenant t = connected();
        OverdueBlockFixtures.on(t.orgId());
        UUID c = monthly(t, adult(t, "deadline@example.com"), "2026-09-10");
        job(NOON).runOnce();
        assertThat(announced(c)).containsExactly("2026-10-10");
        AccountPrincipal owner = staff(t, Role.COORDINATOR);

        changeDays(t, owner, 15);
        changeDays(t, owner, 15);

        assertThat(floor(t)).isEqualTo("2026-10-11");
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ? and action = 'organization.overdue_block_days.update'",
                Integer.class, t.orgId())).isEqualTo(1);
        assertThat(block("2026-10-10")).isZero();
        job(at("2026-10-06")).runOnce();
        assertThat(announced(c)).containsExactly("2026-10-10", "2026-10-11");
        assertThat(block("2026-10-11")).isEqualTo(1);

        assertThatThrownBy(() -> changeDays(t, owner, 14)).isInstanceOf(ApiValidationException.class);
        assertThatThrownBy(() -> changeDays(t, owner, 91)).isInstanceOf(ApiValidationException.class);
        AccountPrincipal assistant = staff(t, Role.ADMINISTRATOR);
        assertThatThrownBy(() -> changeDays(t, assistant, 20)).isInstanceOf(AccessDeniedException.class);
    }

    @Test
    @DisplayName("The preview counts only the overdue students the first day to block holds, of the academy of the session")
    void preview() {
        Tenant t = connected(), other = connected();
        monthly(t, adult(t, "preview@example.com"), "2026-08-10");
        monthly(other, adult(other, "preview-other@example.com"), "2026-08-10");
        AccountPrincipal owner = staff(t, Role.COORDINATOR);

        OverdueBlockFunction.Preview seen;
        try (var ignored = OrganizationContext.open(ScopedAudit.system(t.orgId()))) {
            seen = function().preview(owner, 30);
        }

        assertThat(seen.warnOn()).hasToString("2026-10-06");
        assertThat(seen.blockOn()).hasToString("2026-10-11");
        assertThat(seen.count()).isEqualTo(1);
        assertThat(seen.withoutContact()).isZero();
    }

    @Test
    @DisplayName("Restart (online payment off with a disconnected account, access restored): a new first day only with the block on")
    void restart() {
        Tenant on = connected(), off = connected();
        OverdueBlockFixtures.on(on.orgId());
        for (Tenant t : new Tenant[] {on, off}) {
            transactions.provision(t.orgId(), () -> {
                function().onAccessRestored(new AccessRestored(t.orgId()));
                return null;
            });
        }

        assertThat(floor(on)).isEqualTo("2026-10-11");
        assertThat(floor(off)).isNull();
    }

    @Test
    @DisplayName("Access restored to an academy that has no unit yet does not fail: today is the one of São Paulo")
    void restartWithoutUnit() {
        UUID org = UUID.randomUUID();
        adminJdbc().update("insert into organization (id, name) values (?, 'No unit')", org);
        adminJdbc().update("insert into organization_settings (organization_id) values (?) on conflict do nothing", org);
        OverdueBlockFixtures.on(org);
        transactions.provision(org, () -> {
            function().onAccessRestored(new AccessRestored(org));
            return null;
        });

        assertThat(adminJdbc().queryForObject("select block_starts_on::text from organization_settings where organization_id = ?", String.class, org)).isEqualTo("2026-10-11");
    }

    @Test
    @DisplayName("Turning off shows who is blocked, who was warned and who has 2 unpaid months, each student once and only of the academy")
    void pendingWhenTurningOff() {
        Tenant t = connected(), other = connected();
        OverdueBlockFixtures.on(t.orgId());
        monthly(t, adult(t, "pending-blocked@example.com"), "2026-08-10");
        assertThat(block("2026-10-05")).isEqualTo(1);
        monthly(t, adult(t, "pending-warned@example.com"), "2026-09-10");
        job(NOON).runOnce();
        UUID unpaid = adult(t, "pending-unpaid@example.com");
        UUID first = monthly(t, unpaid, "2026-07-10"), second = monthly(t, unpaid, "2026-08-10");
        adminJdbc().update("update charge set full_months = 1 where id in (?, ?)", first, second);

        assertThat(pending(t)).containsExactly("BLOCKED_STUDENTS=1", "WARNED_STUDENTS=1", "UNPAID_STUDENTS=1");
        assertThat(pending(other)).isEmpty();

        OverdueBlockFixtures.off(t.orgId());
        transactions.provision(t.orgId(), () -> {
            function().switchedOff(t.orgId());
            return null;
        });
        block("2026-10-06");
        assertThat(inAlert(unpaid)).isEqualTo(1);
        assertThat(alertsOf(t)).isZero(); // the window already told: no bell notification
    }

    private List<String> pending(Tenant t) {
        return transactions.provision(t.orgId(), () -> function().pending(t.orgId())).stream().map(g -> g.kind() + "=" + g.count()).toList();
    }

    @Test
    @DisplayName("Off: no warning and no block; 2 unpaid monthly charges raise one bell notification per entry into the alert")
    void offAlertsInstead() {
        Tenant t = connected();
        UUID account = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'ACTIVE')", account, account + "@management.example");
        br.com.ctcore.notification.PortalNoticeFixtures.link(adminJdbc(), t.orgId(), account, "COORDINATOR");
        UUID student = adult(t, "alert@example.com");
        UUID first = monthly(t, student, "2026-07-10"), second = monthly(t, student, "2026-08-10");
        adminJdbc().update("update charge set full_months = 1 where id in (?, ?)", first, second);

        job(NOON).runOnce();
        assertThat(announced(first)).isEmpty();
        assertThat(block("2026-10-05")).isZero();
        block("2026-10-06");

        assertThat(alertsOf(t)).isEqualTo(1);
        assertThat(inAlert(student)).isEqualTo(1);

        adminJdbc().update("update charge set status = 'CANCELED' where id = ?", second);
        block("2026-10-07");
        assertThat(inAlert(student)).isZero();
    }

    @Test
    @DisplayName("RN-INA-12: the alert shows in Atrasos and in the Home only for the academy that does not block, and only its own")
    void alertInTheListAndInTheHome() throws Exception {
        Tenant t = connected(), other = connected();
        UUID student = adult(t, "list@example.com");
        UUID first = monthly(t, student, "2020-07-10"), second = monthly(t, student, "2020-08-10");
        adminJdbc().update("update charge set full_months = 1 where id in (?, ?)", first, second);
        monthly(t, adult(t, "single@example.com"), "2020-07-10");
        AccountPrincipal owner = staff(t, Role.COORDINATOR), outsider = staff(other, Role.COORDINATOR);

        JsonNode list = read(owner, "/charges/overdue?faixa=TWO_UNPAID");
        assertThat(list.get("total").asInt()).isEqualTo(2);
        assertThat(list.at("/items/0/daysToBlock").isNull()).isTrue();
        assertThat(list.at("/items/0/blocked").asBoolean()).isFalse();
        assertThat(list.at("/items/0/modalityRowId").asText()).isNotBlank();
        assertThat(read(owner, "/home/coordinator").at("/units/0/unpaidStudentsCount").asInt()).isEqualTo(1);
        assertThat(read(outsider, "/charges/overdue?faixa=TWO_UNPAID").get("total").asInt()).isZero();

        OverdueBlockFixtures.on(t.orgId());
        assertThat(read(owner, "/charges/overdue?faixa=TWO_UNPAID").get("total").asInt()).isZero();
        assertThat(read(owner, "/home/coordinator").at("/units/0/unpaidStudentsCount").asInt()).isZero();
    }

    @Test
    @DisplayName("RN-INA-12: a charge within its tolerance is not unpaid yet; one charge of more than one month alerts alone only after 30 days late")
    void toleranceAndLongPlan() {
        Tenant t = connected();
        UUID tolerated = adult(t, "tolerance@example.com"), longPlan = adult(t, "long-plan@example.com");
        monthly(t, tolerated, "2026-08-10");
        UUID recent = monthly(t, tolerated, "2026-10-02");
        adminJdbc().update("update charge set tolerance_days = 5 where id = ?", recent);
        UUID quarter = monthly(t, longPlan, "2026-09-05");
        adminJdbc().update("update charge set full_months = 3 where id = ?", quarter);

        block("2026-10-05");
        assertThat(inAlert(tolerated)).isZero();
        assertThat(inAlert(longPlan)).isZero();
        block("2026-10-06");
        assertThat(inAlert(longPlan)).isEqualTo(1);
        assertThat(inAlert(tolerated)).isZero();
        block("2026-10-08");
        assertThat(inAlert(tolerated)).isEqualTo(1);
    }

    private JsonNode read(AccountPrincipal who, String path) throws Exception {
        var response = call(MockMvcRequestBuilders.get("/api/v1" + path), who).getResponse();
        assertThat(response.getStatus()).as(response.getContentAsString()).isEqualTo(200);
        return json.readTree(response.getContentAsString());
    }

    private int alertsOf(Tenant t) {
        return adminJdbc().queryForObject("select count(*) from notification where organization_id = ? and type = 'TWO_UNPAID_MONTHS'", Integer.class, t.orgId());
    }

    private int inAlert(UUID student) {
        return adminJdbc().queryForObject("select count(*) from enrollment_modality where student_id = ? and unpaid_alert_at is not null", Integer.class, student);
    }
}
