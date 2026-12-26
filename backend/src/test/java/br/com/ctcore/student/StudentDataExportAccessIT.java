package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletResponse;

/** RF-LGP-01: acesso (perfis, sessão) e isolamento entre organizações de "Baixar dados" do aluno, com banco real. */
class StudentDataExportAccessIT extends StudentDataExportBase {
    @Test
    @DisplayName("CA6: pela ficha, Professor, Aluno e Responsável recebem 403, sem sessão 401 e aluno de outra organização 404, sem auditoria")
    void fichaRoles() throws Exception {
        Tenant a = tenant(), b = tenant();
        UUID acc = account("aluno@pad.example");
        UUID student = full(a, "Aluno Sintético", acc), foreign = full(b, "Aluno Da B", account("b@pad.example"));

        for (Role role : new Role[] {Role.TEACHER, Role.STUDENT, Role.GUARDIAN}) {
            assertThat(ficha(student, staff(a, role, a.unitId())).getStatus()).as(role.name()).isEqualTo(403);
        }
        assertThat(ficha(student, portal(a, acc, Role.STUDENT)).getStatus()).isEqualTo(403);
        assertThat(ficha(student, null).getStatus()).isEqualTo(401);
        assertThat(ficha(foreign, staff(a, Role.COORDINATOR, a.unitId())).getStatus()).isEqualTo(404);
        assertThat(ficha(UUID.randomUUID(), staff(a, Role.COORDINATOR, a.unitId())).getStatus()).isEqualTo(404);
        assertThat(audits(AUDIT, a.orgId())).isZero();
    }

    @Test
    @DisplayName("CA7: no portal, Professor, Administrador e Coordenador recebem 403, sem sessão 401, sem auditoria; ?studentId= de outro aluno é ignorado")
    void portalRoles() throws Exception {
        Tenant a = tenant();
        UUID acc = account("aluno@pad.example");
        UUID mine = full(a, "Aluno Sintético", acc), other = full(a, "Aluno Alheio", account("alheio@pad.example"));

        for (Role role : new Role[] {Role.TEACHER, Role.ADMINISTRATOR, Role.COORDINATOR}) {
            assertThat(download(PORTAL, staff(a, role, a.unitId())).getStatus()).as(role.name()).isEqualTo(403);
        }
        assertThat(download(PORTAL, null).getStatus()).isEqualTo(401);
        assertThat(audits(AUDIT, a.orgId())).isZero();

        MockHttpServletResponse r = download(PORTAL + "?studentId=" + other, portal(a, acc, Role.STUDENT));

        assertThat(r.getStatus()).isEqualTo(200);
        assertThat(students(r)).hasSize(1);
        assertThat(r.getContentAsString()).contains("Aluno Sintético").doesNotContain("Aluno Alheio");
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where action = ? and entity_id = ?", Integer.class, AUDIT, mine.toString())).isEqualTo(1);
        assertThat(adminJdbc().queryForObject("select count(*) from audit_log where action = ? and entity_id = ?", Integer.class, AUDIT, other.toString())).isZero();
    }

    @Test
    @DisplayName("CA9: as tabelas lidas têm RLS e cada organização só audita e vê a si mesma")
    void isolation() throws Exception {
        Tenant a = tenant(), b = tenant();
        UUID accA = account("a@pad.example"), accB = account("b@pad.example");
        UUID sa = full(a, "Aluno Da A", accA);
        full(b, "Aluno Da B", accB);
        AccountPrincipal coordB = staff(b, Role.COORDINATOR, b.unitId());

        assertThat(download(PORTAL, portal(a, accA, Role.STUDENT)).getStatus()).isEqualTo(200);
        assertThat(ficha(sa, coordB).getStatus()).isEqualTo(404);
        MockHttpServletResponse seenByB = download(PORTAL, portal(b, accB, Role.STUDENT));

        assertThat(seenByB.getContentAsString()).contains("Aluno Da B").doesNotContain("Aluno Da A");
        assertThat(audits(AUDIT, a.orgId())).isEqualTo(1);
        assertThat(audits(AUDIT, b.orgId())).isEqualTo(1);
        for (String table : new String[] {"student", "enrollment", "enrollment_modality", "student_graduation", "charge", "payment", "term_acceptance", "modality_confirmation"}) {
            assertThat(adminJdbc().queryForObject("select relrowsecurity and relforcerowsecurity from pg_class where oid = ('public.' || ?)::regclass", Boolean.class, table))
                    .as(table).isTrue();
        }
    }
}
