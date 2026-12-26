package br.com.ctcore.organization;

import br.com.ctcore.api.error.ApiValidationException;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

/** RF-ORG-01: as cinco regras da organização (colunas de {@code organization_settings}) e as faixas aceitas. */
public record OrganizationRules(int deactivationDays, int formerStudentRetentionMonths, int trialRetentionMonths,
        String crossUnitTraining, boolean notifyGraduation) {
    /** RN-ORG-16: os prazos oferecidos para o acesso de ex-aluno; o valor já salvo fora deles se mantém até ser alterado. */
    static final Set<Integer> RETENTION_OPTIONS = Set.of(3, 6, 12);
    static final Set<String> CROSS_UNIT = Set.of("plan", "allowed", "denied");

    /** Corpo do PATCH: campo ausente vira nulo e é recusado com o campo apontado ({@code rules.<campo>}). */
    public record Request(Integer deactivationDays, Integer formerStudentRetentionMonths, Integer trialRetentionMonths,
            String crossUnitTraining, Boolean notifyGraduation) {}

    public static OrganizationRules validate(Request r, Integer currentRetention) {
        return new OrganizationRules(
                range("deactivationDays", r.deactivationDays(), 15, 90),
                retention(r.formerStudentRetentionMonths(), currentRetention),
                range("trialRetentionMonths", r.trialRetentionMonths(), 1, 60),
                crossUnit(r.crossUnitTraining()),
                required("notifyGraduation", r.notifyGraduation()));
    }

    private static int range(String field, Integer value, int min, int max) {
        if (value == null) throw new ApiValidationException("rules." + field, "obrigatório");
        if (value < min || value > max) throw new ApiValidationException("rules." + field, "use um valor de " + min + " a " + max);
        return value;
    }

    private static int retention(Integer value, Integer current) {
        if (value == null) throw new ApiValidationException("rules.formerStudentRetentionMonths", "obrigatório");
        if (!RETENTION_OPTIONS.contains(value) && !value.equals(current)) {
            throw new ApiValidationException("rules.formerStudentRetentionMonths", "use 3, 6 ou 12 meses");
        }
        return value;
    }

    private static boolean required(String field, Boolean value) {
        if (value == null) throw new ApiValidationException("rules." + field, "obrigatório");
        return value;
    }

    private static String crossUnit(String value) {
        if (value == null || !CROSS_UNIT.contains(value)) throw new ApiValidationException("rules.crossUnitTraining", "use plan, allowed ou denied");
        return value;
    }

    Map<String, Object> auditValues() {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("deactivationDays", deactivationDays);
        m.put("formerStudentRetentionMonths", formerStudentRetentionMonths);
        m.put("trialRetentionMonths", trialRetentionMonths);
        m.put("crossUnitTraining", crossUnitTraining);
        m.put("notifyGraduation", notifyGraduation);
        return m;
    }
}
