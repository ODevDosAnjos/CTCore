package br.com.ctcore.organization;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.api.error.ApiValidationException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class OrganizationRulesTest {
    private static OrganizationRules.Request req(Integer former, Integer trial) {
        return new OrganizationRules.Request(former, trial, true);
    }

    @Test
    @DisplayName("RF-ORG-01: limites das faixas são aceitos")
    void bounds() {
        assertThat(OrganizationRules.validate(req(3, 1), null)).isEqualTo(new OrganizationRules(3, 1, true));
        assertThat(OrganizationRules.validate(req(12, 60), null)).isEqualTo(new OrganizationRules(12, 60, true));
    }

    @Test
    @DisplayName("RF-ORG-01: fora da faixa, nulo ou valor desconhecido aponta rules.<campo>")
    void invalid() {
        assertField(req(0, 6), "rules.formerStudentRetentionMonths");
        assertField(req(12, 61), "rules.trialRetentionMonths");
        assertField(new OrganizationRules.Request(12, 6, null), "rules.notifyGraduation");
    }

    @Test
    @DisplayName("RN-ORG-16: ex-aluno aceita 3, 6, 12 ou o valor já salvo")
    void retention() {
        for (int months : new int[] {3, 6, 12}) assertThat(OrganizationRules.validate(req(months, 6), 24).formerStudentRetentionMonths()).isEqualTo(months);
        assertThat(OrganizationRules.validate(req(24, 6), 24).formerStudentRetentionMonths()).isEqualTo(24);
        assertThatThrownBy(() -> OrganizationRules.validate(req(24, 6), 12)).isInstanceOf(ApiValidationException.class)
                .hasMessageContaining("rules.formerStudentRetentionMonths");
    }

    private static void assertField(OrganizationRules.Request r, String field) {
        assertThatThrownBy(() -> OrganizationRules.validate(r, null)).isInstanceOf(ApiValidationException.class).hasMessageContaining(field);
    }
}
