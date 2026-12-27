package br.com.ctcore.trainingclass;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.OrganizationBase;
import br.com.ctcore.student.EnrollmentFixtures;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** RN-GRA-12: a faixa ao lado do aluno na turma ignora o registro corrigido. */
class TrainingClassStudentsCorrectionIT extends OrganizationBase {
    @Autowired TrainingClasses classes;
    @Autowired OrganizationTransactions transactions;

    @AfterEach
    void clean() {
        adminJdbc().execute("truncate student_graduation, graduation_level, enrollment_modality, enrollment, student_guardian, guardian, student, plan, training_class, "
                + "teacher, unit_modality, organization_modality cascade");
    }

    @Test
    @DisplayName("RN-GRA-12: a lista de alunos da turma mostra a faixa válida, e sem ela nenhuma")
    void beltIgnoresCorrected() {
        Tenant t = tenant();
        UUID student = UUID.randomUUID();
        adminJdbc().update("insert into student (id, organization_id, registered_unit_id, name, name_key, birth_date, email, postal_code, street, number, district, city, state) "
                + "values (?, ?, ?, 'Ana', 'ana', date '1990-01-01', 'ana@aluno.example', '01001000', 'Rua', '1', 'Centro', 'Cidade', 'SP')", student, t.orgId(), t.unitId());
        var enrolled = EnrollmentFixtures.enroll(adminJdbc(), t.orgId(), student, t.unitId(), "ACTIVE", 0, null);
        UUID modality = adminJdbc().queryForObject("select modality_id from enrollment_modality where id = ?", UUID.class, enrolled.row());
        UUID account = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Coordenadora Sintética', 'ACTIVE')", account, account + "@example.com");
        for (String[] level : new String[][] {{"0", "Branca"}, {"1", "Azul"}}) {
            UUID id = UUID.randomUUID();
            adminJdbc().update("insert into graduation_level (id, organization_id, modality_id, position, name, color, max_degree, kids) values (?, ?, ?, ?, ?, '#112233', 4, false)",
                    id, t.orgId(), modality, Integer.parseInt(level[0]), level[1]);
            adminJdbc().update("insert into student_graduation (id, organization_id, student_id, modality_id, level_id, degree, achieved_on, origin, has_proof, "
                    + "registered_by_account_id) values (?, ?, ?, ?, ?, 1, ?::date, false, false, ?)", UUID.randomUUID(), t.orgId(), student, modality, id,
                    level[0].equals("0") ? "2027-01-01" : "2027-01-02", account);
        }
        assertThat(belt(t, enrolled.klass(), modality)).isEqualTo("Azul");
        adminJdbc().update("update student_graduation set corrected = true where achieved_on = date '2027-01-02'");
        assertThat(belt(t, enrolled.klass(), modality)).isEqualTo("Branca");
        adminJdbc().update("update student_graduation set corrected = true");
        assertThat(belt(t, enrolled.klass(), modality)).isNull();
    }

    private String belt(Tenant t, UUID klass, UUID modality) {
        return transactions.provision(t.orgId(), () -> classes.students(klass, modality)).get(0).belt();
    }
}
