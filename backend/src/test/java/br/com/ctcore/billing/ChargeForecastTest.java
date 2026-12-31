package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** RN-MAT-26 (#1270): o que vai nascer, quando e quanto, e a confirmação desse número. */
class ChargeForecastTest {
    private static final LocalDate TODAY = LocalDate.parse("2027-01-05");
    private static final UUID UNIT = UUID.randomUUID(), MODALITY = UUID.randomUUID(), PLAN = UUID.randomUUID();

    private static ChargeForecast.Item later(String informed, Integer day, ChargePricing.BenefitTerms benefit) {
        var due = LocalDate.parse(informed);
        var schedule = EnrollmentSchedule.alreadyTraining(due, day, null);
        return ChargeForecast.later(UNIT, MODALITY, PLAN, 16000, benefit, schedule, day == null ? DueDates.dayOf(due) : day, TODAY);
    }

    @ParameterizedTest(name = "informado {0}: nasce em {1}")
    @CsvSource({"2027-01-05, 2027-01-06", "2027-01-10, 2027-01-06", "2027-01-15, 2027-01-06", "2027-01-20, 2027-01-10", "2027-01-31, 2027-01-21",
            "2027-02-05, 2027-01-26"})
    @DisplayName("nasce 10 dias antes do vencimento, nunca antes de amanhã")
    void born(String informed, String born) {
        assertThat(later(informed, null, null))
                .isEqualTo(new ChargeForecast.Item("MONTHLY", UNIT, MODALITY, LocalDate.parse(informed), LocalDate.parse(born), 0, 16000));
    }

    @Test
    @DisplayName("o dia do aluno que já está no sistema continua: os dias de diferença entram no valor")
    void existingStudent() {
        var item = later("2027-01-20", 12, null);
        assertThat(item.dueOn()).isEqualTo(LocalDate.parse("2027-02-12"));
        assertThat(item.proratedDays()).isEqualTo(23);
        assertThat(item.amountCents()).isEqualTo(16000 + 12266);
    }

    @Test
    @DisplayName("o benefício que vence antes de a cobrança nascer não entra; o que vale nesse dia entra; bolsa de 100% não gera cobrança")
    void benefit() {
        var ends = new ChargePricing.BenefitTerms(null, "PERCENT", 25, LocalDate.parse("2027-01-09"), false);
        assertThat(later("2027-01-20", null, ends).amountCents()).isEqualTo(16000);
        var valid = new ChargePricing.BenefitTerms(null, "PERCENT", 25, LocalDate.parse("2027-01-10"), false);
        assertThat(later("2027-01-20", null, valid).amountCents()).isEqualTo(12000);
        var full = new ChargePricing.BenefitTerms(null, "PERCENT", 100, null, false);
        assertThat(ChargeForecast.of(List.of(later("2027-01-20", null, full)))).isEqualTo(new ChargeForecast(0, 0, List.of()));
    }

    @Test
    @DisplayName("quantidade e total somam só o que tem valor")
    void totals() {
        var fee = new ChargeForecast.Item("ENROLLMENT_FEE", UNIT, null, TODAY, null, 0, 8000);
        var zero = new ChargeForecast.Item("MONTHLY", UNIT, MODALITY, TODAY, null, 0, 0);
        var forecast = ChargeForecast.of(List.of(later("2027-01-20", null, null), zero, fee));
        assertThat(forecast.count()).isEqualTo(2);
        assertThat(forecast.totalCents()).isEqualTo(24000);
        assertThat(forecast.charges()).doesNotContain(zero);
    }

    @Test
    @DisplayName("sem a confirmação, ou com quantidade ou total diferentes, é 409 e nada segue")
    void confirmation() {
        var forecast = new ChargeForecast(2, 24000, List.of());
        assertThatCode(() -> forecast.requireConfirmed(new ChargeForecast.Confirmation(2, 24000L))).doesNotThrowAnyException();
        for (var seen : new ChargeForecast.Confirmation[] {null, new ChargeForecast.Confirmation(null, 24000L), new ChargeForecast.Confirmation(2, null),
                new ChargeForecast.Confirmation(1, 24000L), new ChargeForecast.Confirmation(2, 23999L)}) {
            assertThatThrownBy(() -> forecast.requireConfirmed(seen)).isInstanceOfSatisfying(ApiStatusException.class,
                    e -> assertThat(e.code).isEqualTo(ErrorCode.CHARGES_NOT_CONFIRMED));
        }
    }
}
