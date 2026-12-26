package br.com.ctcore.report;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.organization.OrganizationBase;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.security.access.AccessDeniedException;

/** RN-REL-01, RN-REL-05 e RN-EXP-04 (issue 163, CA7 e CA10): alcance e registro da exportação. Relógio fixo às 02:00 UTC de 27/10/2026. */
@Import(ReportBaseIT.FixedClock.class)
class ReportBaseIT extends OrganizationBase {
    @TestConfiguration
    static class FixedClock {
        @Bean
        @Primary
        Clock reportClock() {
            return Clock.fixed(Instant.parse("2026-10-27T02:00:00Z"), ZoneOffset.UTC);
        }
    }

    @Autowired private ReportScope scope;
    @Autowired private ReportExports exports;

    private AccountPrincipal staff(Tenant t, Role role, UUID... units) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Gestora Sintética', 'ACTIVE')", id, "rel-" + id + "@example.com");
        return new AccountPrincipal(id, UUID.randomUUID(), UUID.randomUUID(), t.orgId(), role, units.length == 0 ? Set.of(t.unitId()) : Set.of(units));
    }

    private UUID unit(Tenant t, String name, String timezone, boolean active) {
        UUID id = UUID.randomUUID();
        adminJdbc().update("insert into unit (id, organization_id, name, short_name, timezone, active) values (?, ?, ?, ?, ?, ?)", id, t.orgId(), name,
                "r" + id.toString().substring(0, 12), timezone, active);
        adminJdbc().update("insert into unit_settings (organization_id, unit_id) values (?, ?)", t.orgId(), id);
        return id;
    }

    private static <T> T as(AccountPrincipal who, Supplier<T> work) {
        try (var ignored = OrganizationContext.open(who)) {
            return work.get();
        }
    }

    private ReportScope.Resolved resolve(AccountPrincipal who, UUID unitId) {
        return as(who, () -> scope.resolve(who, unitId));
    }

    private void record(AccountPrincipal who, UUID unitId) {
        var period = ReportPeriod.of("2026-09-01", "2026-09-30", LocalDate.of(2026, 10, 26));
        as(who, () -> {
            exports.record(who, "financial", period, unitId, 7, "192.0.2.10");
            return null;
        });
    }

    private int exported() {
        return adminJdbc().queryForObject("select count(*) from audit_log where action = 'report.exported'", Integer.class);
    }

    private static ErrorCode code(Throwable error) {
        return ((ApiStatusException) error).code;
    }

    @Test
    @DisplayName("CA7: o Coordenador soma as ativas ou vê uma; o Administrador vê uma das suas")
    void units() {
        var t = tenant();
        UUID second = unit(t, "Zeta", "America/Sao_Paulo", true);
        UUID inactive = unit(t, "Antiga", "America/Sao_Paulo", false);
        var coordinator = staff(t, Role.COORDINATOR);
        var all = resolve(coordinator, null);
        assertThat(all.consolidated()).isTrue();
        assertThat(all.units()).extracting(ReportScope.Unit::id).containsExactly(t.unitId(), second);
        var one = resolve(coordinator, second);
        assertThat(one.consolidated()).isFalse();
        assertThat(one.units()).extracting(ReportScope.Unit::id).containsExactly(second);

        var single = staff(t, Role.ADMINISTRATOR, second);
        assertThat(resolve(single, null).units()).extracting(ReportScope.Unit::id).containsExactly(second);
        assertThat(resolve(single, null).consolidated()).isFalse();
        assertThat(resolve(single, second).units()).hasSize(1);
        assertThat(catchThrowable(() -> resolve(single, t.unitId()))).isInstanceOf(AccessDeniedException.class);
        assertThat(catchThrowable(() -> resolve(single, inactive))).isInstanceOf(AccessDeniedException.class);
        var several = staff(t, Role.ADMINISTRATOR, t.unitId(), second);
        assertThat(code(catchThrowable(() -> resolve(several, null)))).isEqualTo(ErrorCode.UNPROCESSABLE);
        assertThat(resolve(several, t.unitId()).units()).extracting(ReportScope.Unit::id).containsExactly(t.unitId());
    }

    @Test
    @DisplayName("CA7: hoje é a maior data entre os fusos das unidades")
    void today() {
        var t = tenant();
        UUID east = unit(t, "Zeta", "Europe/Lisbon", true);
        var coordinator = staff(t, Role.COORDINATOR);
        assertThat(resolve(coordinator, t.unitId()).today()).isEqualTo("2026-10-26");
        assertThat(resolve(coordinator, east).today()).isEqualTo("2026-10-27");
        assertThat(resolve(coordinator, null).today()).isEqualTo("2026-10-27");
    }

    @Test
    @DisplayName("CA7 e CA10: outra organização é 404; Professor, Aluno e Responsável são 403 e nada é gravado")
    void isolation() {
        var x = tenant();
        var y = tenant();
        for (Role role : new Role[] {Role.COORDINATOR, Role.ADMINISTRATOR}) {
            var who = staff(x, role);
            assertThat(code(catchThrowable(() -> resolve(who, y.unitId())))).as(role.toString()).isEqualTo(ErrorCode.NOT_FOUND);
            assertThat(code(catchThrowable(() -> record(who, y.unitId())))).as(role.toString()).isEqualTo(ErrorCode.NOT_FOUND);
            assertThat(resolve(who, null).units()).extracting(ReportScope.Unit::id).containsExactly(x.unitId());
        }
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            var who = staff(x, role);
            assertThat(catchThrowable(() -> resolve(who, x.unitId()))).as(role.toString()).isInstanceOf(AccessDeniedException.class);
            assertThat(catchThrowable(() -> record(who, x.unitId()))).as(role.toString()).isInstanceOf(AccessDeniedException.class);
        }
        assertThat(exported()).isZero();
    }

    @Test
    @DisplayName("CA10: a exportação grava conta, perfil, IP, relatório, período, unidade e linhas")
    void records() {
        var t = tenant();
        unit(t, "Zeta", "America/Sao_Paulo", true);
        var coordinator = staff(t, Role.COORDINATOR);
        record(coordinator, null);
        var row = adminJdbc().queryForMap("select actor_id, actor_profile, host(ip::inet) as ip, unit_id, after_data ->> 'report' as report, "
                + "after_data ->> 'from' as since, after_data ->> 'to' as until, after_data ->> 'rows' as total, after_data ->> 'unitId' as unit "
                + "from audit_log where action = 'report.exported'");
        assertThat(row).containsEntry("actor_id", coordinator.accountId()).containsEntry("actor_profile", "COORDINATOR").containsEntry("ip", "192.0.2.10")
                .containsEntry("unit_id", null).containsEntry("report", "financial").containsEntry("since", "2026-09-01").containsEntry("until", "2026-09-30")
                .containsEntry("total", "7").containsEntry("unit", null);

        var admin = staff(t, Role.ADMINISTRATOR);
        record(admin, null);
        assertThat(adminJdbc().queryForObject("select unit_id from audit_log where action = 'report.exported' and actor_id = ?", UUID.class, admin.accountId()))
                .isEqualTo(t.unitId());
        assertThat(exported()).isEqualTo(2);
    }
}
