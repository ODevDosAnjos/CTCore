package br.com.ctcore.features;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.isolation.OrganizationTransactions;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RN-ORG-18: "is this function on for this academy?", for routes, jobs, notices and public pages. It only reads; who changes is
 * {@link AcademyFunctionSettings}. A function the platform put in its catalog ({@code platform_feature}, RN-PNL-07) only counts when released to the
 * academy. No cache: a change holds on the next question.
 */
@Service
public class AcademyFunctions {

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;

    public AcademyFunctions(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions) {
        this.jdbc = jdbc;
        this.transactions = transactions;
    }

    /**
     * The same question as {@link #isOn}, as a SQL boolean, for queries that run over many rows. {@code organizationColumn} is written in the code (never
     * input) and must be qualified by its table or alias, e.g. {@code c.organization_id}. The query runs under the organization scope (RLS).
     */
    public static String onSql(AcademyFunction function, String organizationColumn) {
        return "(" + releasedSql(function, organizationColumn) + " and coalesce((select fn_own.enabled from organization_function fn_own where fn_own.organization_id = "
                + organizationColumn + " and fn_own.function_key = '" + function.key() + "'), " + function.byDefault() + "))";
    }

    private static String releasedSql(AcademyFunction function, String organizationColumn) {
        return "(not exists (select 1 from platform_feature fn_catalog where fn_catalog.feature_key = '" + function.key() + "') or exists (select 1 from organization_feature fn_released "
                + "where fn_released.organization_id = " + organizationColumn + " and fn_released.feature_key = '" + function.key() + "' and fn_released.enabled))";
    }

    public boolean isOn(UUID organizationId, AcademyFunction function) {
        return ask(organizationId, onSql(function, "cast(:org as uuid)"));
    }

    /** Refused with 403 FUNCTION_DISABLED and no effect. */
    public void require(UUID organizationId, AcademyFunction function) {
        if (organizationId == null) throw new AccessDeniedException("Organization scope required");
        if (!isOn(organizationId, function)) throw new ApiStatusException(ErrorCode.FUNCTION_DISABLED);
    }

    /** Every function by key, on or off, for the menu and the screens. */
    public Map<String, Boolean> all(UUID organizationId) {
        return transactions.provision(organizationId, () -> {
            Map<String, Boolean> result = new LinkedHashMap<>();
            for (AcademyFunction f : AcademyFunction.values()) result.put(f.key(), isOn(organizationId, f));
            return result;
        });
    }

    /** False when the platform keeps the function back from this academy: then it is not even offered. */
    boolean released(UUID organizationId, AcademyFunction function) {
        return ask(organizationId, releasedSql(function, "cast(:org as uuid)"));
    }

    private boolean ask(UUID organizationId, String condition) {
        return transactions.provision(organizationId, () -> jdbc.sql("select " + condition).param("org", organizationId).query(Boolean.class).single());
    }
}
