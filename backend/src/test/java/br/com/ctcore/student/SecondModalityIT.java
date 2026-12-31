package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** RN-MAT-22 (#1269): a modalidade a mais cobra só os dias até o vencimento do aluno e não paga a taxa de novo. */
class SecondModalityIT extends ScheduleBase {
    @Test
    @DisplayName("Aluno que vence dia 10 entra em outra modalidade em 03/04: paga R$ 37,33 por 7 dias, sem nova taxa, e o mês cheio nasce para 10/04")
    void chargesTheDays() throws Exception {
        Tenant t = tenant();
        var who = account(t, Role.COORDINATOR);
        var s = student(t);
        Offer first = offer(t, 0, 20000), second = offer(t, 1, 16000);
        adminJdbc().update("update unit_settings set enrollment_fee_enabled = true, enrollment_fee_cents = 5000 where unit_id = ?", t.unitId());
        CLOCK.day("2027-03-10");
        enrollment(s, "conclude", request(t, first, null), who, 201);

        CLOCK.day("2027-04-03");
        var preview = enrollment(s, "preview", request(t, second, null), who, 200);
        assertThat(preview.at("/modalities/0/firstCents").asLong()).isEqualTo(3733);
        assertThat(preview.at("/modalities/0/proratedDays").asInt()).isEqualTo(7);
        assertThat(preview.at("/modalities/0/nextDueOn").asText()).isEqualTo("2027-04-10");
        assertThat(preview.at("/units/0/dueDay").asInt()).isEqualTo(10);
        assertThat(preview.at("/units/0/feeCents").asLong()).isZero();
        enrollment(s, "conclude", request(t, second, null), who, 201);

        assertThat(monthly(s, second.modality())).containsExactly("2027-04-03 2027-04-03 2027-04-10 0 7 3733");
        assertThat(adminJdbc().queryForObject("select count(*) from charge where student_id = ? and type = 'ENROLLMENT_FEE'", Long.class, s)).isEqualTo(1);
        generate(t);
        assertThat(monthly(s, second.modality())).containsExactly("2027-04-03 2027-04-03 2027-04-10 0 7 3733", "2027-04-10 2027-04-10 2027-05-10 1 0 16000");
    }

    @Test
    @DisplayName("RN-COB-03: o benefício entra antes dos dias: com 10%, os 7 dias saem por R$ 33,60")
    void withBenefit() throws Exception {
        Tenant t = tenant();
        var who = account(t, Role.COORDINATOR);
        var s = student(t);
        Offer first = offer(t, 0, 20000), second = offer(t, 1, 16000);
        CLOCK.day("2027-03-10");
        enrollment(s, "conclude", request(t, first, null), who, 201);
        CLOCK.day("2027-04-03");
        enrollment(s, "conclude", request(t, second, 10), who, 201);
        assertThat(monthly(s, second.modality())).containsExactly("2027-04-03 2027-04-03 2027-04-10 0 7 3360");
    }
}
