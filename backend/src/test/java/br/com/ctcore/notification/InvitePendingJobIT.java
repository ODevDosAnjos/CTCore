package br.com.ctcore.notification;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import org.slf4j.LoggerFactory;
import br.com.ctcore.organization.OrganizationBase;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-NOT-04: convite sem aceite há 7 dias avisa os Coordenadores, uma vez por convite. */
class InvitePendingJobIT extends OrganizationBase {
    @Autowired JdbcClient jdbc;
    @Autowired br.com.ctcore.isolation.OrganizationTransactions transactions;
    @Autowired Notifications notifications;

    final Clock clock = Clock.fixed(Instant.parse("2026-06-15T12:00:00Z"), ZoneOffset.UTC);

    private UUID invite(Tenant t, String createdAt, String state) {
        UUID account = UUID.randomUUID(), link = UUID.randomUUID(), invite = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Convidada Sintética', 'INVITED')", account, "invnot-" + account + "@example.com");
        adminJdbc().update("insert into account_link (id, account_id, organization_id, role, status) values (?, ?, ?, 'ADMINISTRATOR', 'PENDING')", link, account, t.orgId());
        adminJdbc().update("insert into account_invite (id, account_id, link_id, organization_id, code_hash, expires_at, created_at, used_at, canceled_at) "
                + "values (?, ?, ?, ?, ?, ?::timestamptz, ?::timestamptz, ?::timestamptz, ?::timestamptz)", invite, account, link, t.orgId(), "h" + invite,
                "2026-07-01T00:00:00Z", createdAt, "used".equals(state) ? "2026-06-10T00:00:00Z" : null, "canceled".equals(state) ? "2026-06-10T00:00:00Z" : null);
        return invite;
    }

    @Test
    @DisplayName("R2: falha ao avisar vai ao log só com a classe da exceção, sem o endereço")
    void failureLogsOnlyClass() {
        var t = tenant();
        linked(t.orgId(), Role.COORDINATOR, "invnot-");
        invite(t, "2026-06-08T12:00:00Z", "open");
        Notifications failing = org.mockito.Mockito.mock(Notifications.class);
        org.mockito.Mockito.doThrow(new IllegalStateException("falha convite-erro@example.com")).when(failing)
                .publish(org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(),
                        org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any(), org.mockito.ArgumentMatchers.any());
        Logger root = (Logger) LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME);
        ListAppender<ILoggingEvent> logs = new ListAppender<>();
        logs.start();
        root.addAppender(logs);
        try {
            new InvitePendingJob(transactions, jdbc, failing, clock).runOnce();
        } finally {
            root.detachAppender(logs);
        }
        assertThat(logs.list).anySatisfy(e -> assertThat(e.getFormattedMessage()).contains("invite pending notice failed").contains("cause=IllegalStateException"));
        assertThat(logs.list).noneMatch(e -> e.getFormattedMessage().contains("convite-erro") || e.getThrowableProxy() != null);
    }

    @Test
    @DisplayName("CA7: convite de 7 dias sem uso nem cancelamento avisa os Coordenadores; usado, cancelado e de 6 dias não; repetir não duplica")
    void notifiesOnce() {
        var t = tenant();
        var coordinator = linked(t.orgId(), Role.COORDINATOR, "invnot-");
        var admin = linked(t.orgId(), Role.ADMINISTRATOR, "invnot-", t.unitId());
        UUID old = invite(t, "2026-06-08T12:00:00Z", "open");
        invite(t, "2026-06-08T12:00:00Z", "used");
        invite(t, "2026-06-08T12:00:00Z", "canceled");
        invite(t, "2026-06-09T12:00:00Z", "open");
        var job = new InvitePendingJob(transactions, jdbc, notifications, clock);

        assertThat(job.runOnce()).isEqualTo(1);
        assertThat(job.runOnce()).isEqualTo(1);
        var rows = adminJdbc().queryForList("select type, ref_type, ref_id, link_id, params::text as params from notification");
        assertThat(rows).hasSize(1);
        assertThat(rows.get(0)).containsEntry("type", "INVITE_PENDING").containsEntry("ref_type", "invite").containsEntry("ref_id", old)
                .containsEntry("link_id", coordinator.activeLinkId());
        assertThat((String) rows.get(0).get("params")).contains("Convidada Sintética").contains("\"role\": \"ADMINISTRATOR\"")
                .contains(adminJdbc().queryForObject("select link_id from account_invite where id = ?", UUID.class, old).toString());
        assertThat(admin.activeLinkId()).isNotEqualTo(rows.get(0).get("link_id"));
    }

    private UUID guest() {
        UUID account = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Convidada Sintética', 'INVITED')", account, "invnot-" + account + "@example.com");
        return account;
    }

    /** Convite aberto e vencido da conta no papel; devolve o vínculo. */
    private UUID invited(Tenant t, UUID account, Role role) {
        UUID link = UUID.randomUUID(), invite = UUID.randomUUID();
        adminJdbc().update("insert into account_link (id, account_id, organization_id, role, status) values (?, ?, ?, ?, 'PENDING')", link, account, t.orgId(), role.name());
        adminJdbc().update("insert into account_invite (id, account_id, link_id, organization_id, code_hash, expires_at, created_at) "
                + "values (?, ?, ?, ?, ?, '2026-07-01T00:00:00Z'::timestamptz, '2026-06-08T12:00:00Z'::timestamptz)", invite, account, link, t.orgId(), "h" + invite);
        return link;
    }

    private UUID teacher(Tenant t, UUID account) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into teacher (id, organization_id, name, name_key, account_id) values (?, ?, 'Professora Sintética', ?, ?)", id, t.orgId(), "professora " + id, account);
        adminJdbc().update("insert into teacher_unit (organization_id, teacher_id, unit_id) values (?, ?, ?)", t.orgId(), id, t.unitId());
        return id;
    }

    private UUID adult(Tenant t, UUID account) {
        UUID id = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Aluna Sintetica", "1990-01-01");
        adminJdbc().update("update student set account_id = ? where id = ?", account, id);
        return id;
    }

    private UUID guardian(Tenant t, UUID account, String cpf) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into guardian (id, organization_id, account_id, name, cpf, phone) values (?, ?, ?, 'Responsável', ?, '11987654321')", id, t.orgId(), account, cpf);
        return id;
    }

    /** Menor ligado ao responsável em {@code since}. */
    private UUID child(Tenant t, UUID guardian, String since) {
        UUID id = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), "Menor Sintetico", "2015-01-01");
        adminJdbc().update("insert into student_guardian (organization_id, student_id, guardian_id, financial, created_at) values (?, ?, ?, false, ?::timestamptz)", t.orgId(), id, guardian, since);
        return id;
    }

    private Map<String, Object> notified(Tenant t, Role role) {
        return adminJdbc().queryForMap("select params ->> 'role' as role, params ->> 'recordId' as record, params ->> 'personName' as person from notification "
                + "where organization_id = ? and params ->> 'role' = ?", t.orgId(), role.name());
    }

    private int status(String path, AccountPrincipal who) throws Exception {
        return call(MockMvcRequestBuilders.get("/api/v1" + path), who).getResponse().getStatus();
    }

    @Test
    @DisplayName("Issue 1188 CA7/CA9: a notificação leva o papel e a ficha do convidado na própria organização; no Responsável, o primeiro aluno ligado, nunca o anonimizado")
    void carriesTheRecord() {
        Tenant a = tenant(), b = tenant();
        linked(a.orgId(), Role.COORDINATOR, "invnot-");
        linked(b.orgId(), Role.COORDINATOR, "invnot-");
        UUID teacherAccount = guest(), studentAccount = guest(), guardianAccount = guest();
        // A mesma conta convidada nas duas organizações: cada notificação aponta o cadastro da sua.
        UUID teacherA = teacher(a, teacherAccount), teacherB = teacher(b, teacherAccount), studentA = adult(a, studentAccount), studentB = adult(b, studentAccount);
        UUID guardianA = guardian(a, guardianAccount, "52998224725"), guardianB = guardian(b, guardianAccount, "52998224725");
        UUID gone = child(a, guardianA, "2026-01-01T00:00:00Z"), second = child(a, guardianA, "2026-03-01T00:00:00Z"), first = child(a, guardianA, "2026-02-01T00:00:00Z");
        UUID childB = child(b, guardianB, "2026-01-01T00:00:00Z");
        adminJdbc().update("update student set anonymized_at = '2026-05-01T00:00:00Z' where id = ?", gone);
        for (Tenant t : new Tenant[] {a, b}) {
            invited(t, teacherAccount, Role.TEACHER);
            invited(t, studentAccount, Role.STUDENT);
            invited(t, guardianAccount, Role.GUARDIAN);
        }
        UUID admin = invited(a, guest(), Role.ADMINISTRATOR);
        new InvitePendingJob(transactions, jdbc, notifications, clock).runOnce();

        assertThat(notified(a, Role.TEACHER)).containsEntry("record", teacherA.toString()).containsEntry("person", "Convidada Sintética");
        assertThat(notified(b, Role.TEACHER)).containsEntry("record", teacherB.toString());
        assertThat(notified(a, Role.STUDENT)).containsEntry("record", studentA.toString());
        assertThat(notified(b, Role.STUDENT)).containsEntry("record", studentB.toString());
        assertThat(notified(a, Role.GUARDIAN)).containsEntry("record", first.toString());
        assertThat(second).isNotEqualTo(first);
        assertThat(notified(b, Role.GUARDIAN)).containsEntry("record", childB.toString());
        assertThat(notified(a, Role.ADMINISTRATOR)).containsEntry("record", admin.toString());
    }

    @Test
    @DisplayName("Issue 1188 CA8: convidado sem ficha na organização é avisado do mesmo jeito, só com o papel")
    void withoutRecord() {
        Tenant t = tenant();
        linked(t.orgId(), Role.COORDINATOR, "invnot-");
        UUID guardianAccount = guest();
        guardian(t, guardianAccount, "52998224725");
        invited(t, guardianAccount, Role.GUARDIAN);
        invited(t, guest(), Role.STUDENT);
        new InvitePendingJob(transactions, jdbc, notifications, clock).runOnce();
        assertThat(notified(t, Role.GUARDIAN)).containsEntry("record", null);
        assertThat(notified(t, Role.STUDENT)).containsEntry("record", null);
    }

    @Test
    @DisplayName("Issue 1188: o id da notificação não abre nada a mais: a ficha responde 200 a quem a alcança e o mesmo 404 de sempre a outra unidade e a outra organização")
    void recordKeepsItsReach() throws Exception {
        Tenant a = tenant(), b = tenant();
        linked(a.orgId(), Role.COORDINATOR, "invnot-");
        UUID teacherAccount = guest(), studentAccount = guest(), otherUnit = UUID.randomUUID();
        teacher(a, teacherAccount);
        adult(a, studentAccount);
        invited(a, teacherAccount, Role.TEACHER);
        invited(a, studentAccount, Role.STUDENT);
        adminJdbc().update("insert into unit (id, organization_id, name, short_name, active) values (?, ?, 'Segunda', ?, true)", otherUnit, a.orgId(), "u" + otherUnit.toString().substring(0, 12));
        adminJdbc().update("insert into unit_settings (organization_id, unit_id) values (?, ?) on conflict do nothing", a.orgId(), otherUnit);
        AccountPrincipal admin = who(a, Role.ADMINISTRATOR);
        AccountPrincipal elsewhere = new AccountPrincipal(admin.accountId(), admin.sessionId(), admin.activeLinkId(), a.orgId(), Role.ADMINISTRATOR, Set.of(otherUnit));
        new InvitePendingJob(transactions, jdbc, notifications, clock).runOnce();

        for (String path : new String[] {"/teachers/" + notified(a, Role.TEACHER).get("record"), "/students/" + notified(a, Role.STUDENT).get("record")}) {
            assertThat(status(path, who(a, Role.COORDINATOR))).as(path).isEqualTo(200);
            assertThat(status(path, elsewhere)).as("outra unidade " + path).isEqualTo(404);
            assertThat(status(path, who(b, Role.COORDINATOR))).as("outra organização " + path).isEqualTo(404);
            String missing = path.substring(0, path.lastIndexOf('/') + 1) + UUID.randomUUID();
            assertThat(status(missing, who(b, Role.COORDINATOR))).isEqualTo(404);
        }
    }
}
