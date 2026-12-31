package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.ChargePricing.BenefitTerms;
import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** RN-COB-02 (#1269): dias avulsos em centavos, sem banco. */
class ProRataTest {
    @ParameterizedTest(name = "{0} centavos, {1} mês(es), {2} dia(s): {3}")
    @CsvSource({"16000, 1, 7, 3733", "14400, 1, 7, 3360", "16000, 1, 30, 16000", "16000, 1, 31, 16000", "16000, 1, 0, 0", "0, 1, 7, 0",
            "45000, 3, 7, 3500", "10000, 3, 7, 777", "10000, 3, 90, 3333", "60000, 6, 15, 5000", "120000, 12, 10, 3333", "1, 1, 29, 0"})
    @DisplayName("RN-COB-02: valor do período dividido por 30 dias por mês, arredondado para baixo no fim, nunca mais que um mês")
    void days(long net, int months, int days, long expected) {
        assertThat(ProRata.cents(net, months, days)).isEqualTo(expected);
    }

    @Test
    @DisplayName("RN-COB-02 e RN-COB-03: o benefício entra antes dos dias; o desconto gravado é o do mês")
    void chargeWithBenefit() {
        var ten = new BenefitTerms(UUID.randomUUID(), "PERCENT", 10, null, false);
        var month = ChargePricing.compose(UUID.randomUUID(), 16000, ten, LocalDate.of(2027, 4, 5));
        var days = ChargePricing.charge(month, 0, 7);
        assertThat(days.amountCents()).isEqualTo(3360);
        assertThat(days.planCents()).isEqualTo(16000);
        assertThat(days.benefitCents()).isEqualTo(1600);
        assertThat(days.benefitId()).isEqualTo(ten.id());
        assertThat(ChargePricing.charge(month, 1, 0).amountCents()).isEqualTo(14400);
        assertThat(ChargePricing.charge(month, 1, 14).amountCents()).isEqualTo(14400 + 6720);
    }
}
