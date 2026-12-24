package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.deactivation.RetentionAccessJob;
import br.com.ctcore.identity.Role;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;

/** RN-INA-09 (issue 109): o acesso do ex-aluno sem débito acaba no prazo da organização e volta com a nova matrícula. */
@Import(PortalClock.class)
class RetentionAccessJobIT extends SituationBase {
    @Autowired RetentionAccessJob job;

    private UUID link(Tenant t, UUID account, String role) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into account_link (id, account_id, organization_id, role, status) values (?, ?, ?, ?, 'ACTIVE')", id, account, t.orgId(), role);
        return id;
    }

    private String state(UUID link) {
        return adminJdbc().queryForObject("select status from account_link where id = ?", String.class, link);
    }

    /** Encerra a modalidade ao meio-dia (São Paulo) do dia dado. */
    private void endedOn(UUID row, LocalDate day) {
        adminJdbc().update("update enrollment_modality set status = 'ENDED', ended_at = (?::date + time '12:00') at time zone 'America/Sao_Paulo' where id = ?", day, row);
    }

    @Test
    @DisplayName("CA7: desliga no prazo, uma vez; na véspera, com débito, ou responsável com outro aluno ativo, nada muda")
    void ends() {
        Tenant t = tenant();
        UUID studentAccount = account("ex@portal.example"), eveAccount = account("vespera@portal.example"), debtAccount = account("debito@portal.example"),
                parent = account("pai@portal.example"), busyParent = account("mae@portal.example");
        UUID expired = student(t, "Ex Aluno", "1990-01-01", studentAccount), eve = student(t, "Aluno Vespera", "1990-01-01", eveAccount),
                debtor = student(t, "Aluno Devedor", "1990-01-01", debtAccount), child = student(t, "Filho Ex", "2015-01-01", null),
                sibling = student(t, "Filho Ativo", "2015-01-01", null);
        LocalDate limit = TODAY.minusMonths(12);
        endedOn(setup(t, expired, 0).row(), limit);
        endedOn(setup(t, eve, 0).row(), limit.plusDays(1));
        Setup owing = setup(t, debtor, 0);
        endedOn(owing.row(), limit);
        charge(t, debtor, owing.row(), TODAY.minusDays(400));
        endedOn(setup(t, child, 0).row(), limit);
        setup(t, sibling, 0);
        guardian(t, parent, "52998224725", true, child);
        guardian(t, busyParent, "11144477735", false, child, sibling);
        UUID a = link(t, studentAccount, "STUDENT"), b = link(t, eveAccount, "STUDENT"), c = link(t, debtAccount, "STUDENT"),
                d = link(t, parent, "GUARDIAN"), e = link(t, busyParent, "GUARDIAN");

        assertThat(job.runOnce()).isEqualTo(2);
        assertThat(state(a)).isEqualTo("ENDED");
        assertThat(state(d)).isEqualTo("ENDED");
        assertThat(state(b)).isEqualTo("ACTIVE");
        assertThat(state(c)).isEqualTo("ACTIVE");
        assertThat(state(e)).isEqualTo("ACTIVE");
        assertThat(job.runOnce()).isZero();
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where action = 'link.ended' and organization_id = ?", Integer.class, t.orgId())).isEqualTo(2);
        assertThat(adminJdbc().queryForObject("select count(*) from student where organization_id = ?", Integer.class, t.orgId())).isEqualTo(5);
    }

    @Test
    @DisplayName("CA7: a falha numa organização é registrada e não derruba a execução")
    void failureDoesNotStop() {
        var jdbc = org.mockito.Mockito.mock(org.springframework.jdbc.core.simple.JdbcClient.class, org.mockito.Mockito.RETURNS_DEEP_STUBS);
        org.mockito.Mockito.when(jdbc.sql(org.mockito.ArgumentMatchers.anyString()).query(UUID.class).list()).thenReturn(java.util.List.of(UUID.randomUUID()));
        var transactions = org.mockito.Mockito.mock(br.com.ctcore.isolation.OrganizationTransactions.class);
        org.mockito.Mockito.when(transactions.execute(org.mockito.ArgumentMatchers.any())).thenThrow(new IllegalStateException("falha"));
        new RetentionAccessJob(transactions, jdbc, null, null, java.time.Clock.fixed(java.time.Instant.parse("2026-12-16T15:00:00Z"), java.time.ZoneOffset.UTC)).run();
        org.mockito.Mockito.verify(transactions).execute(org.mockito.ArgumentMatchers.any());
    }

    @Test
    @DisplayName("CA7: a nova matrícula religa só o que o prazo desligou")
    void restores() throws Exception {
        Tenant t = tenant();
        UUID studentAccount = account("ex@portal.example"), manual = account("pai@portal.example");
        UUID s = student(t, "Ex Aluno", "1990-01-01", studentAccount);
        Setup a = setup(t, s, 0);
        endedOn(a.row(), TODAY.minusMonths(13));
        guardian(t, manual, "52998224725", false, s);
        UUID own = link(t, studentAccount, "STUDENT"), other = link(t, manual, "GUARDIAN");
        adminJdbc().update("update account_link set status = 'ENDED' where id = ?", other);
        assertThat(job.runOnce()).isEqualTo(1);

        String one = "{\"unitId\":\"" + t.unitId() + "\",\"modalityId\":\"" + a.modality() + "\",\"primaryClassId\":\"" + a.klass() + "\",\"planId\":\"" + a.plan() + "\"}";
        assertThat(send(coordinator(t), "POST", "/students/" + s + "/modalities", "{\"modalities\":[" + one + "]}")).isEqualTo(201);
        assertThat(state(own)).isEqualTo("ACTIVE");
        assertThat(state(other)).isEqualTo("ENDED");
    }
}
