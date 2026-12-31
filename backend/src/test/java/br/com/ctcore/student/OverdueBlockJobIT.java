package br.com.ctcore.student;

import br.com.ctcore.notification.PortalNoticeFixtures;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;

import br.com.ctcore.billing.MonthlyGeneration;
import br.com.ctcore.deactivation.OverdueBlockJob;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.isolation.OrganizationTransactions;
import java.time.Clock;
import java.util.List;
import java.util.UUID;
import java.util.function.Supplier;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-INA-03, RN-INA-01, 02, 04 (issue 111): a tarefa diária de bloqueio. */
@Import(PortalClock.class)
class OverdueBlockJobIT extends BlockBase {
    @Autowired MonthlyGeneration generation;

    @Test
    @DisplayName("CA1: só depois das 6h do fuso da unidade; repetir não duplica bloqueio, auditoria nem e-mail")
    void afterSixLocalOnce() {
        Tenant saoPaulo = connected(), manaus = connected();
        adminJdbc().update("update unit set timezone = 'America/Manaus' where id = ?", manaus.unitId());
        UUID a = adult(saoPaulo, "sp@aluno.example"), b = adult(manaus, "am@aluno.example");
        UUID rowA = setup(saoPaulo, a, 0).row(), rowB = setup(manaus, b, 0).row();
        charge(saoPaulo, a, rowA, DUE_TO_BLOCK);
        charge(manaus, b, rowB, DUE_TO_BLOCK);
        UUID account = PortalNoticeFixtures.studentAccount(adminJdbc(), a);

        assertThat(block("2026-12-16T08:59:00Z")).isZero(); // 05:59 em São Paulo
        assertThat(block("2026-12-16T09:30:00Z")).isEqualTo(1); // 06:30 em São Paulo, 05:30 em Manaus
        assertThat(situation(rowA)).isEqualTo("BLOCKED_OVERDUE");
        assertThat(situation(rowB)).isEqualTo("ACTIVE");
        assertThat(block("2026-12-16T10:30:00Z")).isEqualTo(1);
        assertThat(block(NOW)).isZero();
        assertThat(auditsOf("student.modality_blocked", a.toString())).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select actor_type from audit_log where action = 'student.modality_blocked' and entity_id = ?", String.class, a.toString()))
                .isEqualTo("SYSTEM");
        assertThat(mails("MODALITY_BLOCKED", "sp@aluno.example")).isEqualTo(1);
        assertThat(mails("MODALITY_BLOCKED", "am@aluno.example")).isEqualTo(1);
        // #1288: um aviso por bloqueio, mesmo com a tarefa repetida.
        assertThat(PortalNoticeFixtures.rows(adminJdbc(), "MODALITY_BLOCKED")).singleElement()
                .satisfies(n -> assertThat(n.get("account_id")).isEqualTo(account));
    }

    @Test
    @DisplayName("CA2: na véspera nada muda; no dia bloqueia só a modalidade da cobrança, com o prazo da organização; parcela também conta e a diferença de reajuste antiga não")
    void onTheDayOnlyThatModality() {
        Tenant t = connected();
        UUID s = adult(t, "duas@aluno.example");
        UUID overdue = setup(t, s, 0).row(), other = setup(t, s, 1).row();
        charge(t, s, overdue, DUE_TO_BLOCK);
        UUID installment = adult(t, "parcela@aluno.example"), diff = adult(t, "reajuste@aluno.example");
        UUID rowI = setup(t, installment, 0).row(), rowD = setup(t, diff, 0).row();
        type(charge(t, installment, rowI, DUE_TO_BLOCK), "INSTALLMENT");
        type(charge(t, diff, rowD, DUE_TO_BLOCK), "READJUSTMENT_DIFF");

        assertThat(block("2026-12-15T15:00:00Z")).isZero();
        assertThat(block(NOW)).isEqualTo(2);
        assertThat(situation(overdue)).isEqualTo("BLOCKED_OVERDUE");
        assertThat(situation(other)).isEqualTo("ACTIVE");
        assertThat(situation(rowI)).isEqualTo("BLOCKED_OVERDUE");
        assertThat(situation(rowD)).isEqualTo("ACTIVE");

        Tenant longer = connected();
        adminJdbc().update("update organization_settings set deactivation_days = 40 where organization_id = ?", longer.orgId());
        UUID s40 = adult(longer, "quarenta@aluno.example");
        UUID row40 = setup(longer, s40, 0).row();
        charge(longer, s40, row40, DUE_TO_BLOCK);
        assertThat(block(NOW)).isZero();
        assertThat(block("2026-12-26T15:00:00Z")).isEqualTo(1);
    }

    private void type(UUID charge, String type) {
        adminJdbc().update("update charge set type = ?, reference_month = null, description = 'Cobrança' where id = ?", type, charge);
    }

    @Test
    @DisplayName("CA3: avulsa, matrícula, em conferência, pagamento sem baixa e unidade desconectada não bloqueiam; os dias em conferência adiam")
    void whatDoesNotCount() {
        Tenant t = connected();
        UUID s = adult(t, "isento@aluno.example");
        UUID row = setup(t, s, 0).row();
        type(charge(t, s, row, DUE_TO_BLOCK.minusDays(100)), "ONE_OFF");
        type(charge(t, s, row, DUE_TO_BLOCK.minusDays(101)), "ENROLLMENT_FEE");
        UUID review = charge(t, s, row, DUE_TO_BLOCK.minusMonths(2));
        adminJdbc().update("update charge set status = 'IN_REVIEW' where id = ?", review);
        UUID unmatched = charge(t, s, row, DUE_TO_BLOCK.minusMonths(1));
        UUID attempt = UUID.randomUUID();
        adminJdbc().update("insert into payment_attempt (id, organization_id, unit_id, method, amount_cents, provider_id, expires_at) values (?, ?, ?, 'PIX', 15000, 'p-1', now())",
                attempt, t.orgId(), t.unitId());
        adminJdbc().update("insert into payment_duplicate (id, organization_id, charge_id, attempt_id, unit_id, amount_cents, method, provider_id, kind) "
                + "values (gen_random_uuid(), ?, ?, ?, ?, 15000, 'PIX', 'p-1', 'UNMATCHED')", t.orgId(), unmatched, attempt, t.unitId());
        assertThat(block(NOW)).isZero();

        UUID paused = charge(t, s, row, DUE_TO_BLOCK);
        adminJdbc().update("update charge set block_pause_days = 3 where id = ?", paused);
        assertThat(block(NOW)).isZero();
        br.com.ctcore.db.AccountFixtures.forget(t.unitId());
        assertThat(block("2026-12-19T15:00:00Z")).isZero();
        br.com.ctcore.db.AccountFixtures.connect(t.unitId(), "acct-test");
        assertThat(block("2026-12-19T15:00:00Z")).isEqualTo(1);
    }

    @Test
    @DisplayName("CA4: a bloqueada sai da turma, do comunicado, da graduação e da geração de mensalidade")
    void effects() throws Exception {
        Tenant t = connected();
        UUID s = adult(t, "turma@aluno.example");
        Setup setup = setup(t, s, 0);
        UUID teacherAccount = account("prof@gestao.example");
        adminJdbc().update("update teacher set account_id = ? where id = (select head_teacher_id from training_class where id = ?)", teacherAccount, setup.klass());
        UUID teacher = adminJdbc().queryForObject("select head_teacher_id from training_class where id = ?", UUID.class, setup.klass());
        adminJdbc().update("insert into lesson (id, organization_id, unit_id, class_id, lesson_date, starts_at, ends_at, teacher_id) "
                + "values (gen_random_uuid(), ?, ?, ?, date '2026-12-17', time '18:00', time '19:00', ?)", t.orgId(), t.unitId(), setup.klass(), teacher);
        AccountPrincipal coordinator = coordinator(t), professor = portal(t, teacherAccount, Role.TEACHER);
        charge(t, s, setup.row(), DUE_TO_BLOCK);
        UUID level = UUID.randomUUID();
        adminJdbc().update("insert into graduation_level (id, organization_id, modality_id, position, name, color, max_degree, kids) values (?, ?, ?, 90, 'Faixa do teste', '#112233', 4, false)",
                level, t.orgId(), setup.modality());
        adminJdbc().update("insert into student_graduation (id, organization_id, student_id, modality_id, level_id, degree, achieved_on, origin, has_proof, registered_by_account_id) "
                + "values (gen_random_uuid(), ?, ?, ?, ?, 0, date '2026-01-10', false, false, ?)", t.orgId(), s, setup.modality(), level, coordinator.accountId());
        adminJdbc().update("update organization_modality set graduation_enabled = true where organization_id = ? and modality_id = ?", t.orgId(), setup.modality());
        var batch = fetch(coordinator, "/graduations/batch-context?classId=" + setup.klass());
        assertThat(batch.get("students")).hasSize(1);
        assertThat(fetch(professor, "/home/teacher").at("/next/students")).hasSize(1);

        block(NOW);

        assertThat(fetch(professor, "/home/teacher").at("/next/students")).isEmpty();
        assertThat(fetch(coordinator, "/graduations/batch-context?classId=" + setup.klass()).get("students")).isEmpty();
        var preview = call(MockMvcRequestBuilders.post("/api/v1/announcements/preview").contentType("application/json")
                .content("{\"targetKind\":\"UNIT\",\"unitId\":\"" + t.unitId() + "\",\"channels\":[]}"), coordinator).getResponse();
        assertThat(body(preview).get("students").asInt()).isZero();
        try (var ignored = OrganizationContext.open(ScopedAudit.system(t.orgId()))) {
            assertThat(transactions.execute(() -> generation.runUnit(t.orgId(), t.unitId())).created()).isZero();
        }
    }

    @Test
    @DisplayName("CA1: a falha numa organização é registrada e não impede as outras")
    void failureDoesNotStop() {
        var inService = Mockito.mock(br.com.ctcore.subscription.OrganizationsInService.class);
        Mockito.when(inService.ids()).thenReturn(List.of(UUID.randomUUID(), UUID.randomUUID()));
        var tx = Mockito.mock(OrganizationTransactions.class);
        Mockito.when(tx.execute(any(Supplier.class))).thenThrow(new IllegalStateException("falha")).thenReturn(List.of());
        new OverdueBlockJob(tx, null, inService, null, null, null, null, Clock.systemUTC()).run();
        Mockito.verify(tx, Mockito.times(2)).execute(any());
    }

    @Test
    @DisplayName("Issue 1289: os bloqueios da mesma pessoa na mesma rodada vão num e-mail só, com uma linha por modalidade e o caminho do Financeiro")
    void onePersonOneEmail() {
        Tenant t = connected();
        UUID s = adult(t, "juntos@aluno.example");
        charge(t, s, setup(t, s, 0).row(), DUE_TO_BLOCK);
        charge(t, s, setup(t, s, 1).row(), DUE_TO_BLOCK);

        assertThat(block(NOW)).isEqualTo(2);

        assertThat(mails("MODALITY_BLOCKED", "juntos@aluno.example")).isEqualTo(1);
        var message = adminJdbc().queryForMap("select subject from email_message where template = 'MODALITY_BLOCKED' and to_email = 'juntos@aluno.example'");
        assertThat(message.get("subject")).isEqualTo("Modalidades bloqueadas");
    }
}
