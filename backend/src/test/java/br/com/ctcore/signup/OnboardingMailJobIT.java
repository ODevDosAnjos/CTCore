package br.com.ctcore.signup;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.mail.EmailService;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentMatchers;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/** RN-CAD-07 (issue 149): e-mails dos dias 0, 2 e 5, pelo relógio fixo. */
class OnboardingMailJobIT extends SignupBase {
    @Autowired OnboardingMailJob job;
    @Autowired EmailService email;
    @Autowired OrganizationTransactions transactions;
    @Autowired JdbcClient jdbc;

    private UUID born() throws Exception {
        UUID signup = confirmedSignup(null);
        paidByCard(signup, "k");
        return admin.queryForObject("select organization_id from signup where id = ?", UUID.class, signup);
    }

    private List<String> sent() {
        return admin.queryForList("select template from email_message where template like 'ONBOARDING%' order by created_at, template", String.class);
    }

    private void after(int hours) {
        clock.now = clock.now.plus(Duration.ofHours(hours));
    }

    @Test
    @DisplayName("RN-CAD-07: CA10: dia 0 na primeira execução, dia 2 após 48 h, dia 5 após 120 h, sem repetir; só Coordenador ativo recebe")
    void schedule() throws Exception {
        UUID org = born();
        admin.update("insert into account (email, name, password_hash, status) values ('adm@exemplo.test', 'Adm Teste', 'x', 'ACTIVE')");
        admin.update("insert into account_link (account_id, organization_id, role, status, starts_on) "
                + "select id, ?, 'ADMINISTRATOR', 'ACTIVE', date '2026-12-16' from account where email = 'adm@exemplo.test'", org);
        assertThat(job.runOnce()).isEqualTo(1);
        assertThat(job.runOnce()).isZero();
        after(47);
        assertThat(job.runOnce()).isZero();
        after(1);
        assertThat(job.runOnce()).isEqualTo(1);
        after(72);
        assertThat(job.runOnce()).isEqualTo(1);
        assertThat(job.runOnce()).isZero();
        assertThat(sent()).containsExactly("ONBOARDING_WELCOME", "ONBOARDING_CLASSES", "ONBOARDING_PAYMENT");
        assertThat(admin.queryForList("select distinct to_email from email_message where template like 'ONBOARDING%'", String.class))
                .containsExactly("maria@exemplo.test");
    }

    @Test
    @DisplayName("RN-CAD-07: CA10: passo feito não sai; dia 2 vencido junto com o dia 5 não sai atrasado")
    void done() throws Exception {
        UUID org = born();
        admin.update("insert into payment_account (id, organization_id, nickname, reference, status_at, is_default) values (?, ?, 'Conta', 'ref', now(), true)",
                UUID.randomUUID(), org);
        after(130);
        assertThat(job.runOnce()).isEqualTo(1);
        assertThat(sent()).containsExactly("ONBOARDING_WELCOME");
        assertThat(admin.queryForObject("select day2_sent_at is not null and day5_sent_at is not null from onboarding", Boolean.class)).isTrue();
    }

    @Test
    @DisplayName("RN-CAD-07: CA10: falha numa organização não impede as outras")
    void failure() throws Exception {
        UUID first = born();
        UUID second = UUID.randomUUID();
        admin.update("insert into organization (id, name) values (?, 'Outra')", second);
        admin.update("insert into unit (id, organization_id, name, short_name) values (?, ?, 'Sede', 'outra')", UUID.randomUUID(), second);
        admin.update("insert into onboarding (organization_id, created_at) values (?, ?::timestamptz)", second, clock.now.toString());
        admin.update("insert into account_link (account_id, organization_id, role, status, starts_on) "
                + "select account_id, ?, 'COORDINATOR', 'ACTIVE', date '2026-12-16' from account_link where organization_id = ?", second, first);
        EmailService broken = Mockito.spy(email);
        Mockito.doThrow(new IllegalStateException("x")).when(broken).sendUnfiltered(ArgumentMatchers.eq(first), ArgumentMatchers.any(), ArgumentMatchers.any(),
                ArgumentMatchers.<Object>any());
        assertThat(new OnboardingMailJob(transactions, jdbc, broken, clock, "https://app.test/").runOnce()).isEqualTo(1);
        assertThat(admin.queryForObject("select welcome_sent_at from onboarding where organization_id = ?", Object.class, first)).isNull();
        assertThat(admin.queryForObject("select welcome_sent_at is not null from onboarding where organization_id = ?", Boolean.class, second)).isTrue();
    }
}
