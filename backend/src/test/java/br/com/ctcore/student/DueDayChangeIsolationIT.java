package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.BillingFixtures;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-ACE e isolamento (#1269): ver e mudar o dia de vencimento só dentro da academia, do alcance e do perfil. */
class DueDayChangeIsolationIT extends ScheduleBase {
    private int[] attempt(UUID student, AccountPrincipal who) throws Exception {
        String url = "/api/v1/students/" + student + "/enrollment/due-day";
        return new int[] {call(MockMvcRequestBuilders.get(url + "?day=20"), who).getResponse().getStatus(),
                call(MockMvcRequestBuilders.put(url).contentType("application/json").content("{\"dueDay\":20,\"totalCents\":21333}"), who).getResponse().getStatus()};
    }

    @Test
    @DisplayName("Outra academia e Administrador fora da academia 404; Professor, Aluno e Responsável 403; sem sessão 401; nada muda")
    void isolated() throws Exception {
        CLOCK.day("2027-04-03");
        Tenant a = tenant(), b = tenant();
        UUID s = student(a);
        UUID row = BillingFixtures.modality(adminJdbc(), a.orgId(), a.unitId(), s, 10, 16000);
        BillingFixtures.nextDue(adminJdbc(), row, "2027-04-10");

        for (Role role : new Role[] {Role.ADMINISTRATOR, Role.COORDINATOR}) {
            assertThat(attempt(s, account(b, role))).as(role.name()).containsExactly(404, 404);
        }
        var admin = account(a, Role.ADMINISTRATOR);
        var elsewhere = new AccountPrincipal(admin.accountId(), admin.sessionId(), admin.activeLinkId(), a.orgId(), Role.ADMINISTRATOR, Set.of(UUID.randomUUID()));
        assertThat(attempt(s, elsewhere)).containsExactly(404, 404);
        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            assertThat(attempt(s, account(a, role))).as(role.name()).containsExactly(403, 403);
        }
        assertThat(attempt(s, null)).containsExactly(401, 401);
        assertThat(adminJdbc().queryForObject("select e.due_day || ' ' || em.next_due_on from enrollment_modality em join enrollment e on e.id = em.enrollment_id where em.id = ?",
                String.class, row)).isEqualTo("10 2027-04-10");
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where organization_id in (?, ?) and action = 'student.due_day_changed'", Long.class,
                a.orgId(), b.orgId())).isZero();

        assertThat(attempt(s, admin)).containsExactly(200, 200);
    }
}
