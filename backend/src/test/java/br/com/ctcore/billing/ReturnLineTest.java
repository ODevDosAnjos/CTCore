package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** RN-INA-05 (#1276): o que os avisos dizem quando o banco recusa o período entre a conta e a gravação. */
class ReturnLineTest {
    @Test
    @DisplayName("A volta sem cobrança mantém a modalidade e o próximo vencimento, sem valor, dias nem vencimento")
    void notCharged() {
        var day = LocalDate.of(2026, 12, 16);
        var quoted = new ReturnCharges.ReturnLine(UUID.randomUUID(), "Aluno Fictício", "Jiu-Jitsu", ReturnCharges.Outcome.CHARGED, false, 27,
                day.plusDays(27), 14400, day, day.plusDays(27));

        assertThat(quoted.notCharged()).isEqualTo(new ReturnCharges.ReturnLine(quoted.modalityRowId(), "Aluno Fictício", "Jiu-Jitsu",
                ReturnCharges.Outcome.NOT_CHARGED, false, 0, day.plusDays(27), 0, null, day.plusDays(27)));
    }
}
