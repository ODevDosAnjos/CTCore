package br.com.ctcore.student;

import br.com.ctcore.notification.PortalNoticeFixtures;
import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import java.time.OffsetDateTime;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;

/** RN-INA-06 e 07 (issue 110): reativação manual, carência da bloqueada pela gestão e prazo de bloqueio do zero. O relógio é 16/12/2026. */
@Import(PortalClock.class)
class ManualReactivationIT extends BlockBase {
    private int reactivate(AccountPrincipal who, UUID student, UUID row) throws Exception {
        return send(who, "POST", "/students/" + student + "/reactivation", "{\"modalityRowIds\":[\"" + row + "\"],\"reason\":\"AGREEMENT\",\"totalCents\":0}");
    }

    private void blockedAt(UUID row, String instant) {
        status(row, "BLOCKED_MANAGEMENT");
        adminJdbc().update("update enrollment_modality set blocked_at = ?::timestamptz where id = ?", OffsetDateTime.parse(instant), row);
    }

    @Test
    @DisplayName("CA3: reativada com débito, volta a Ativa e só é bloqueada de novo em D + prazo")
    void deadlineStartsOver() throws Exception {
        Tenant t = connected();
        UUID s = adult(t, "debito@aluno.example");
        UUID account = PortalNoticeFixtures.studentAccount(adminJdbc(), s);
        UUID row = setup(t, s, 0).row();
        UUID charge = charge(t, s, row, DUE_TO_BLOCK);
        adminJdbc().update("update charge set block_pause_days = 3, block_not_before = date '2027-03-01' where id = ?", charge);
        status(row, "BLOCKED_OVERDUE");
        AccountPrincipal coordinator = coordinator(t);

        assertThat(reactivate(coordinator, s, row)).isEqualTo(200);

        assertThat(situation(row)).isEqualTo("ACTIVE");
        // #1275: the date a late warning had pushed does not survive the reactivation.
        assertThat(adminJdbc().queryForObject("select block_not_before::text from charge where id = ?", String.class, charge)).isNull();
        assertThat(auditsOf("student.modality_reactivated", s.toString())).isEqualTo(1);
        assertThat(mails("MODALITY_REACTIVATED", "debito@aluno.example")).isZero(); // issue 1289: só no portal
        assertThat(PortalNoticeFixtures.rows(adminJdbc(), "MODALITY_REACTIVATED")).singleElement()
                .satisfies(n -> assertThat(n.get("account_id")).isEqualTo(account));
        assertThat(fetch(coordinator, "/students/" + s + "/enrollment").at("/modalities/0/blocksOn").asText()).isEqualTo("2027-01-15");
        assertThat(block("2027-01-14T15:00:00Z")).isZero();
        assertThat(block("2027-01-15T15:00:00Z")).isEqualTo(1);
    }

    @Test
    @DisplayName("CA4: a bloqueada pela gestão só volta a partir de D + 2 no fuso da unidade; a por atraso não tem carência")
    void grace() throws Exception {
        Tenant t = connected();
        UUID s = adult(t, "carencia@aluno.example");
        UUID row = setup(t, s, 0).row();
        AccountPrincipal coordinator = coordinator(t);
        for (String recent : new String[] {"2026-12-16T12:00:00Z", "2026-12-15T12:00:00Z"}) {
            blockedAt(row, recent);
            var response = call(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/students/" + s + "/reactivation")
                    .contentType("application/json").content("{\"modalityRowIds\":[\"" + row + "\"],\"reason\":\"AGREEMENT\",\"totalCents\":0}"), coordinator).getResponse();
            assertThat(response.getStatus()).as(recent).isEqualTo(422);
            assertThat(response.getContentAsString()).contains("a partir de 1");
            assertThat(situation(row)).isEqualTo("BLOCKED_MANAGEMENT");
        }
        blockedAt(row, "2026-12-15T02:00:00Z"); // 14/12 às 23h em São Paulo
        assertThat(reactivate(coordinator, s, row)).isEqualTo(200);
        assertThat(situation(row)).isEqualTo("ACTIVE");

        status(row, "BLOCKED_OVERDUE");
        adminJdbc().update("update enrollment_modality set blocked_at = ?::timestamptz where id = ?", PortalClock.stamp(), row);
        assertThat(reactivate(coordinator, s, row)).isEqualTo(200);
    }

    @Test
    @DisplayName("CA2: modalidade ativa, perfil e isolamento são recusados sem mudança")
    void refused() throws Exception {
        Tenant t = connected(), other = connected();
        UUID s = adult(t, "nao@aluno.example");
        UUID row = setup(t, s, 0).row(), active = setup(t, s, 1).row();
        status(row, "BLOCKED_OVERDUE");

        assertThat(reactivate(coordinator(t), s, active)).isEqualTo(409);
        assertThat(reactivate(who(t, Role.TEACHER), s, row)).isEqualTo(403);
        assertThat(reactivate(manager(t, Role.ADMINISTRATOR), s, row)).isEqualTo(404);
        assertThat(reactivate(coordinator(other), s, row)).isEqualTo(404);
        assertThat(situation(row)).isEqualTo("BLOCKED_OVERDUE");
        assertThat(auditsOf("student.modality_reactivated", s.toString())).isZero();
    }
}
