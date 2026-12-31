package br.com.ctcore.features;

import java.util.Arrays;
import java.util.Optional;

/**
 * RN-ORG-18: the functions an academy turns on and off. Only the ones that exist in the system are listed (RNF-57). The initial value holds while the
 * academy has no row in {@code organization_function}; the key goes to the database, to the API and to the audit.
 */
public enum AcademyFunction {
    /** RN-INA-13 (#1277): the order here is the order of the cards, the one of the table of RN-ORG-18. */
    PAUSE("pause", false),
    /** RN-INA-01 (#1275). */
    OVERDUE_BLOCK("overdue-block", false),
    PAYABLES("payables", true);

    private final String key;
    private final boolean byDefault;

    AcademyFunction(String key, boolean byDefault) {
        this.key = key;
        this.byDefault = byDefault;
    }

    public String key() {
        return key;
    }

    public boolean byDefault() {
        return byDefault;
    }

    public static Optional<AcademyFunction> of(String key) {
        return Arrays.stream(values()).filter(f -> f.key.equals(key)).findFirst();
    }
}
