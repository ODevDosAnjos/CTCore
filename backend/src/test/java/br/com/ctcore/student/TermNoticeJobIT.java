package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.organization.OrganizationBase;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;

/** Issue 1183 (RN-COM-11, RN-MAT-11): o aviso único do termo nunca aceito. Hoje: 15/06/2026, 12:00 UTC. */
@Import(TermNoticeJobIT.FixedClock.class)
class TermNoticeJobIT extends OrganizationBase {
    @TestConfiguration
    static class FixedClock {
        @Bean
        @Primary
        Clock termClock() {
            return Clock.fixed(Instant.parse("2026-06-15T12:00:00Z"), ZoneOffset.UTC);
        }
    }

    @Autowired TermNoticeJob job;

    private UUID student(Tenant t, String name, String birth, String enrolledAt) {
        UUID id = BillingFixtures.student(adminJdbc(), t.orgId(), t.unitId(), name, birth);
        EnrollmentFixtures.enroll(adminJdbc(), t.orgId(), id, t.unitId(), "ACTIVE", 0, null);
        adminJdbc().update("update enrollment set enrolled_at = ?::timestamptz where student_id = ?", enrolledAt, id);
        return id;
    }

    /** Conta com vínculo e o convite feito em {@code invitedAt}. */
    private UUID account(Tenant t, String email, String role, String linkStatus, String invitedAt) {
        UUID account = UUID.randomUUID(), link = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, status) values (?, ?, 'INVITED')", account, email);
        adminJdbc().update("insert into account_link (id, account_id, organization_id, role, status) values (?, ?, ?, ?, ?)", link, account, t.orgId(), role, linkStatus);
        adminJdbc().update("insert into account_invite (account_id, link_id, organization_id, code_hash, expires_at, created_at) values (?, ?, ?, ?, ?::timestamptz + interval '7 days', ?::timestamptz)",
                account, link, t.orgId(), "h" + account, invitedAt, invitedAt);
        return account;
    }

    private UUID adult(Tenant t, String name, String email, String enrolledAt) {
        UUID id = student(t, name, "1990-01-01", enrolledAt);
        adminJdbc().update("update student set email = ?, account_id = ? where id = ?", email, account(t, email, "STUDENT", "PENDING", enrolledAt), id);
        return id;
    }

    private UUID guardian(Tenant t, UUID account, UUID student, boolean financial) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into guardian (id, organization_id, account_id, name, cpf, phone) values (?, ?, ?, 'Responsável', ?, '11987654321')", id, t.orgId(), account,
                String.valueOf(10000000000L + Math.abs(id.hashCode()) % 1000000000L));
        adminJdbc().update("insert into student_guardian (organization_id, student_id, guardian_id, financial) values (?, ?, ?, ?)", t.orgId(), student, id, financial);
        return id;
    }

    private void accepted(Tenant t, UUID student, UUID account) {
        adminJdbc().update("insert into term_acceptance (id, organization_id, student_id, kind, event, version, account_id, ip) values (gen_random_uuid(), ?, ?, 'ENROLLMENT', 'ACCEPTED', 1, ?, '127.0.0.1')",
                t.orgId(), student, account);
    }

    private List<String> to() {
        return adminJdbc().queryForList("select to_email from email_message where template = 'TERM_PENDING' order by 1", String.class);
    }

    @Test
    @DisplayName("CA18: 3 dias depois da matrícula, uma vez; com 2 dias ou convite refeito há 1 dia, ainda não")
    void onceAfterThreeDays() {
        Tenant t = tenant();
        UUID due = adult(t, "Aluna Pendente", "pendente@example.test", "2026-06-12T12:00:00Z");
        adult(t, "Aluno Recente", "recente@example.test", "2026-06-12T12:00:01Z");
        UUID again = student(t, "Aluno Convidado Ontem", "1990-01-01", "2026-05-01T12:00:00Z");
        adminJdbc().update("update student set email = 'ontem@example.test', account_id = ? where id = ?", account(t, "ontem@example.test", "STUDENT", "PENDING", "2026-06-14T12:00:00Z"), again);
        assertThat(job.runOnce()).isEqualTo(1);
        assertThat(to()).containsExactly("pendente@example.test");
        assertThat(adminJdbc().queryForObject("select body from email_message where template = 'TERM_PENDING'", String.class)).contains("Aluna Pendente", "/portal/termo", "convite");
        assertThat(adminJdbc().queryForList("select entity_id from audit_log where organization_id = ? and action = 'student.term_notice' and actor_type = 'SYSTEM'", String.class, t.orgId()))
                .containsExactly(due.toString());
        assertThat(job.runOnce()).isZero();
        assertThat(to()).hasSize(1);
    }

    @Test
    @DisplayName("CA19: no menor, só o responsável financeiro; dois filhos num e-mail só")
    void financialGuardian() {
        Tenant t = tenant();
        UUID bia = student(t, "Bia Silva", "2015-01-01", "2026-06-01T12:00:00Z"), caio = student(t, "Caio Silva", "2017-01-01", "2026-06-01T12:00:00Z");
        UUID mother = guardian(t, account(t, "mae@example.test", "GUARDIAN", "ACTIVE", "2026-06-01T12:00:00Z"), bia, true);
        adminJdbc().update("insert into student_guardian (organization_id, student_id, guardian_id, financial) values (?, ?, ?, true)", t.orgId(), caio, mother);
        guardian(t, account(t, "pai@example.test", "GUARDIAN", "ACTIVE", "2026-06-01T12:00:00Z"), bia, false);
        assertThat(job.runOnce()).isEqualTo(2);
        assertThat(to()).containsExactly("mae@example.test");
        assertThat(adminJdbc().queryForObject("select body from email_message where template = 'TERM_PENDING'", String.class)).contains("Bia Silva e Caio Silva");
    }

    @Test
    @DisplayName("CA20: quem já aceitou não recebe quando sai versão nova com aceite; quem a migração marcou também não")
    void neverForNewVersion() {
        Tenant t = tenant();
        UUID ok = adult(t, "Aluno Aceitou", "aceitou@example.test", "2026-05-01T12:00:00Z");
        accepted(t, ok, adminJdbc().queryForObject("select account_id from student where id = ?", UUID.class, ok));
        adminJdbc().update("insert into terms_version (id, organization_id, kind, version, body, reaccept, published_by_account_id) select gen_random_uuid(), ?, 'ENROLLMENT', 2, 'Texto fictício do termo novo', true, account_id from student where id = ?", t.orgId(), ok);
        UUID old = adult(t, "Aluno Antigo", "antigo@example.test", "2026-05-01T12:00:00Z");
        adminJdbc().update("update student set term_notice_at = now() where id = ?", old);
        assertThat(job.runOnce()).isZero();
        assertThat(to()).isEmpty();
    }

    @Test
    @DisplayName("RN-COM-11: sem quem aceite, com o acesso encerrado, com problema no e-mail ou sem modalidade ativa, espera sem marcar")
    void waitsForSomeoneToAccept() {
        Tenant t = tenant();
        UUID alone = student(t, "Sem Conta", "1990-01-01", "2026-05-01T12:00:00Z");
        UUID ended = adult(t, "Sem Acesso", "encerrado@example.test", "2026-05-01T12:00:00Z");
        adminJdbc().update("update account_link set status = 'ENDED' where account_id = (select account_id from student where id = ?)", ended);
        UUID problem = adult(t, "Com Problema", "problema@example.test", "2026-05-01T12:00:00Z");
        adminJdbc().update("update student set email_problem_at = now() where id = ?", problem);
        UUID blocked = adult(t, "Bloqueado", "bloqueado@example.test", "2026-05-01T12:00:00Z");
        adminJdbc().update("update enrollment_modality set status = 'BLOCKED_OVERDUE' where student_id = ?", blocked);
        assertThat(job.runOnce()).isZero();
        assertThat(to()).isEmpty();
        assertThat(adminJdbc().queryForObject("select count(*) from student where term_notice_at is not null", Integer.class)).isZero();

        adminJdbc().update("update student set email_problem_at = null where id = ?", problem);
        adminJdbc().update("update student set email = 'chegou@example.test', account_id = ? where id = ?", account(t, "chegou@example.test", "STUDENT", "PENDING", "2026-06-10T12:00:00Z"), alone);
        assertThat(job.runOnce()).isEqualTo(2);
        assertThat(to()).containsExactly("chegou@example.test", "problema@example.test");
    }

    @Test
    @DisplayName("CA21: o mesmo endereço em duas academias recebe um aviso de cada uma, no escopo dela")
    void perOrganization() {
        Tenant a = tenant(), b = tenant();
        UUID first = adult(a, "Aluna Dupla", "dupla@example.test", "2026-05-01T12:00:00Z");
        UUID account = adminJdbc().queryForObject("select account_id from student where id = ?", UUID.class, first);
        UUID second = student(b, "Aluna Dupla", "1990-01-01", "2026-05-01T12:00:00Z");
        adminJdbc().update("insert into account_link (account_id, organization_id, role, status) values (?, ?, 'STUDENT', 'ENDED')", account, b.orgId());
        adminJdbc().update("update student set email = 'dupla@example.test', account_id = ? where id = ?", account, second);
        assertThat(job.runOnce()).isEqualTo(1);
        assertThat(adminJdbc().queryForList("select organization_id from email_message where template = 'TERM_PENDING'", UUID.class)).containsExactly(a.orgId());
        adminJdbc().update("update account_link set status = 'ACTIVE' where organization_id = ?", b.orgId());
        assertThat(job.runOnce()).isEqualTo(1);
        assertThat(adminJdbc().queryForList("select organization_id from email_message where template = 'TERM_PENDING'", UUID.class)).containsExactlyInAnyOrder(a.orgId(), b.orgId());
    }
}
