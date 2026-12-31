package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.LocalDate;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** RN-MAT-26 (#1270): os limites do próximo vencimento informado. */
class NextDueRuleTest {
    private static final LocalDate TODAY = LocalDate.parse("2027-01-05");

    @ParameterizedTest
    @CsvSource({"2027-01-05", "2027-01-31", "2027-02-05"})
    @DisplayName("de hoje até 31 dias à frente, a data vale")
    void accepted(String informed) {
        assertThat(NextDueRule.problem(LocalDate.parse(informed), TODAY, 1)).isEmpty();
    }

    @Test
    @DisplayName("sem data, ontem e 32 dias à frente são recusados, com o que fazer na mensagem")
    void refused() {
        assertThat(NextDueRule.problem(null, TODAY, 1)).contains("informe o próximo vencimento");
        assertThat(NextDueRule.problem(TODAY.minusDays(1), TODAY, 1)).get().asString().contains("mês seguinte", "Nova cobrança");
        assertThat(NextDueRule.problem(TODAY.plusDays(32), TODAY, 1)).contains("use uma data até 05/02/2027");
    }

    @ParameterizedTest(name = "{0} meses: até {1}")
    @CsvSource({"1, 2027-02-05", "3, 2027-04-05", "6, 2027-07-05", "12, 2028-01-05"})
    @DisplayName("no plano de vários meses, vale até o fim do período")
    void severalMonths(int months, String latest) {
        assertThat(NextDueRule.latest(TODAY, months)).isEqualTo(LocalDate.parse(latest));
        assertThat(NextDueRule.problem(LocalDate.parse(latest), TODAY, months)).isEmpty();
        assertThat(NextDueRule.problem(LocalDate.parse(latest).plusDays(1), TODAY, months)).isPresent();
    }
}
