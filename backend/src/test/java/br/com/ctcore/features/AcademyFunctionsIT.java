package br.com.ctcore.features;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.organization.OrganizationBase;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.access.AccessDeniedException;

/** RN-ORG-18 (#1274): the question "is it on?", with the academy's own choice and the platform release on top (RN-PNL-07). */
class AcademyFunctionsIT extends OrganizationBase {
    @Autowired AcademyFunctions functions;

    private void own(UUID org, boolean enabled) {
        adminJdbc().update("insert into organization_function (organization_id, function_key, enabled, updated_at) values (?, 'payables', ?, now())", org, enabled);
    }

    private List<UUID> onInSql() {
        return adminJdbc().queryForList("select o.id from organization o where " + AcademyFunctions.onSql(AcademyFunction.PAYABLES, "o.id"), UUID.class);
    }

    @Test
    @DisplayName("RN-ORG-18: with no row the initial value holds; the academy's row wins and reaches only that academy")
    void initialAndOwnChoice() {
        var a = tenant();
        var b = tenant();
        assertThat(functions.all(a.orgId())).isEqualTo(Map.of("pause", false, "payables", true, "overdue-block", false));
        assertThat(onInSql()).contains(a.orgId(), b.orgId());

        own(a.orgId(), false);

        assertThat(functions.isOn(a.orgId(), AcademyFunction.PAYABLES)).isFalse();
        assertThat(functions.isOn(b.orgId(), AcademyFunction.PAYABLES)).isTrue();
        assertThat(onInSql()).contains(b.orgId()).doesNotContain(a.orgId());
        assertThatThrownBy(() -> functions.require(a.orgId(), AcademyFunction.PAYABLES))
                .isInstanceOfSatisfying(ApiStatusException.class, e -> assertThat(e.code).isEqualTo(ErrorCode.FUNCTION_DISABLED));
        assertThatThrownBy(() -> functions.require(null, AcademyFunction.PAYABLES)).isInstanceOf(AccessDeniedException.class);
    }

    @Test
    @DisplayName("RN-PNL-07: a function in the platform catalog only holds for who it was released to")
    void platformRelease() {
        var a = tenant();
        var b = tenant();
        adminJdbc().update("insert into platform_feature (feature_key) values ('payables')");
        adminJdbc().update("insert into organization_feature (organization_id, feature_key, enabled) values (?, 'payables', true)", b.orgId());

        assertThat(functions.isOn(a.orgId(), AcademyFunction.PAYABLES)).isFalse();
        assertThat(functions.released(a.orgId(), AcademyFunction.PAYABLES)).isFalse();
        assertThat(functions.isOn(b.orgId(), AcademyFunction.PAYABLES)).isTrue();
        assertThat(onInSql()).contains(b.orgId()).doesNotContain(a.orgId());
        // Released and turned off by the Owner: off.
        own(b.orgId(), false);
        assertThat(functions.isOn(b.orgId(), AcademyFunction.PAYABLES)).isFalse();
    }
}
