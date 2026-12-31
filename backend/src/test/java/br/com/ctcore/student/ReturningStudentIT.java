package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Role;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** RN-MAT-19 e RN-COB-02 (#1269): o ex-aluno que volta não paga de novo os dias que já estão cobrados; o cancelado e o devolvido não contam. */
class ReturningStudentIT extends ScheduleBase {
    /** Matricula em 05/03 (cobre até 05/04), deixa a primeira cobrança na situação dada, encerra e volta em 20/03. */
    private record Return(Tenant t, java.util.UUID student, Offer offer, com.fasterxml.jackson.databind.JsonNode preview) {}

    private Return comeBack(String status) throws Exception {
        Tenant t = tenant();
        var who = account(t, Role.COORDINATOR);
        var s = student(t);
        Offer o = offer(t, 0, 20000);
        enrollment(s, "conclude", request(t, o, null), who, 201);
        adminJdbc().update("update charge set status = ? where student_id = ?", status, s);
        adminJdbc().update("update enrollment_modality set status = 'ENDED', ended_at = timestamptz '2027-03-12T15:00:00Z' where student_id = ?", s);
        CLOCK.day("2027-03-20");
        var preview = enrollment(s, "preview", request(t, o, null), who, 200);
        enrollment(s, "conclude", request(t, o, null), who, 201);
        return new Return(t, s, o, preview);
    }

    @ParameterizedTest
    @ValueSource(strings = {"OPEN", "PAID"})
    @DisplayName("D2: com o período ainda coberto, nada é cobrado agora; o dia passa a 20 e a próxima, em 20/04, leva os 15 dias desde 05/04")
    void stillCovered(String status) throws Exception {
        Return r = comeBack(status);
        assertThat(r.preview().at("/modalities/0/firstCents").asLong()).isZero();
        assertThat(r.preview().at("/modalities/0/nextDueOn").asText()).isEqualTo("2027-04-20");
        assertThat(r.preview().at("/units/0/dueDay").asInt()).isEqualTo(20);
        assertThat(r.preview().at("/units/0/secondChargeCents").asLong()).isEqualTo(30000);
        assertThat(monthly(r.student(), r.offer().modality())).containsExactly("2027-03-05 2027-03-05 2027-04-05 1 0 20000");

        CLOCK.day("2027-04-10");
        generate(r.t());
        assertThat(monthly(r.student(), r.offer().modality())).containsExactly("2027-03-05 2027-03-05 2027-04-05 1 0 20000",
                "2027-04-20 2027-04-05 2027-05-20 1 15 30000");
    }

    @ParameterizedTest
    @ValueSource(strings = {"CANCELED", "REFUNDED"})
    @DisplayName("D2: cobrança cancelada ou devolvida não cobre nada; a volta cobra o mês inteiro hoje")
    void notCovered(String status) throws Exception {
        Return r = comeBack(status);
        assertThat(r.preview().at("/modalities/0/firstCents").asLong()).isEqualTo(20000);
        assertThat(r.preview().at("/modalities/0/nextDueOn").asText()).isEqualTo("2027-04-20");
        assertThat(monthly(r.student(), r.offer().modality())).containsExactly("2027-03-05 2027-03-05 2027-04-05 1 0 20000",
                "2027-03-20 2027-03-20 2027-04-20 1 0 20000");
    }
}
