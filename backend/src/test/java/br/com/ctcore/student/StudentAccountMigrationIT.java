package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.db.PostgresIT;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;

/** Issue 1172 (CA7, CA12): a V139 liga os adultos já convidados quando não há dúvida de quem é a conta, mesmo com dono sem BYPASSRLS. */
class StudentAccountMigrationIT extends PostgresIT {
    private static final String CPF_1 = "52998224725", CPF_2 = "11144477735", CPF_3 = "39053344705";
    JdbcTemplate jdbc = adminJdbc();

    @AfterEach
    void dropCheckSchema() {
        jdbc.execute("drop schema if exists v139_check cascade");
        jdbc.execute("drop role if exists v139_owner");
    }

    private UUID org() {
        UUID org = UUID.randomUUID();
        jdbc.update("insert into v139_check.organization (id, name) values (?, 'Academia Fictícia')", org);
        jdbc.update("insert into v139_check.unit (id, organization_id, name, short_name) values (?, ?, 'Unidade', ?)", org, org, "u-" + org);
        return org;
    }

    private UUID account(String email) {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into v139_check.account (id, email, status) values (?, ?, 'ACTIVE')", id, email);
        return id;
    }

    /** Conta com vínculo de Aluno na organização. */
    private UUID account(UUID org, String email, String status) {
        UUID id = account(email);
        link(org, id, status);
        return id;
    }

    private void link(UUID org, UUID account, String status) {
        jdbc.update("insert into v139_check.account_link (account_id, organization_id, role, status) values (?, ?, 'STUDENT', ?)", account, org, status);
    }

    /** A unidade de cada organização tem o mesmo id dela. */
    private UUID student(UUID org, String email, String birth, String cpf) {
        UUID id = UUID.randomUUID();
        jdbc.update("insert into v139_check.student (id, organization_id, registered_unit_id, name, name_key, birth_date, email, cpf) "
                + "values (?, ?, ?, 'Aluno Fictício', 'aluno ficticio', ?::date, ?, ?)", id, org, org, birth, email, cpf);
        return id;
    }

    private UUID adult(UUID org, String email) {
        return student(org, email, "1990-01-01", null);
    }

    private void guardian(UUID org, UUID account, String cpf) {
        jdbc.update("insert into v139_check.guardian (id, organization_id, account_id, name, cpf, phone) values (gen_random_uuid(), ?, ?, 'Responsável', ?, '11987654321')",
                org, account, cpf);
    }

    private UUID linked(UUID student) {
        return jdbc.queryForObject("select account_id from v139_check.student where id = ?", UUID.class, student);
    }

    @Test
    @DisplayName("CA7, CA12: liga ativo, pendente, responsável que treina e a mesma pessoa em duas organizações; o ambíguo, o menor, o anonimizado e o encerrado ficam sem")
    void migrates() {
        jdbc.execute("drop schema if exists v139_check cascade");
        var config = Flyway.configure().initSql(SIDE_SCHEMA).dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .schemas("v139_check").createSchemas(true).locations("classpath:db/migration");
        config.target("138?").load().migrate(); // "?": a versão anterior pode ainda não existir nesta base
        UUID org = org(), other = org();

        UUID activeAccount = account(org, "ativo@aluno.example", "ACTIVE"), active = adult(org, "Ativo@Aluno.example");
        UUID invitedAccount = account(org, "pendente@aluno.example", "PENDING"), invited = adult(org, "pendente@aluno.example");
        UUID parentAccount = account(org, "pai@familia.example", "ACTIVE"), parent = student(org, "pai@familia.example", "1980-01-01", CPF_1);
        guardian(org, parentAccount, CPF_1);
        UUID bothAccount = account(org, "duas@aluno.example", "ACTIVE");
        link(other, bothAccount, "PENDING");
        UUID here = adult(org, "duas@aluno.example"), there = adult(other, "duas@aluno.example");
        UUID kept = account("antiga@aluno.example"), linkedBefore = adult(org, "outra@aluno.example");
        account(org, "outra@aluno.example", "ACTIVE");
        jdbc.update("update v139_check.student set account_id = ? where id = ?", kept, linkedBefore);

        account(org, "casal@aluno.example", "ACTIVE");
        UUID coupleA = adult(org, "casal@aluno.example"), coupleB = adult(org, "CASAL@aluno.example");
        guardian(org, account(org, "mae@familia.example", "ACTIVE"), CPF_2);
        UUID stranger = student(org, "mae@familia.example", "1990-01-01", CPF_3);
        account(org, "menor@aluno.example", "ACTIVE");
        UUID minor = student(org, "menor@aluno.example", "2020-01-01", null);
        account(org, "anonimo@aluno.example", "ACTIVE");
        UUID anonymized = adult(org, "anonimo@aluno.example");
        jdbc.update("update v139_check.student set anonymized_at = now() where id = ?", anonymized);
        account(org, "encerrado@aluno.example", "ENDED");
        UUID ended = adult(org, "encerrado@aluno.example");

        // Como em produção: o dono das tabelas não é superusuário nem ignora a RLS.
        jdbc.execute("create role v139_owner nosuperuser nobypassrls");
        jdbc.execute("""
                do $$
                declare r record;
                begin
                    execute 'alter schema v139_check owner to v139_owner';
                    for r in select c.oid::regclass as name from pg_class c where c.relnamespace = 'v139_check'::regnamespace and c.relkind in ('r', 'p', 'v') loop
                        execute format('alter table %s owner to v139_owner', r.name);
                    end loop;
                    for r in select p.oid::regprocedure as name from pg_proc p where p.pronamespace = 'v139_check'::regnamespace loop
                        execute format('alter routine %s owner to v139_owner', r.name);
                    end loop;
                end $$""");
        config.initSql(SIDE_SCHEMA + "; set role v139_owner").target("139?").load().migrate();

        assertThat(linked(active)).isEqualTo(activeAccount);
        assertThat(linked(invited)).isEqualTo(invitedAccount);
        assertThat(linked(parent)).isEqualTo(parentAccount);
        assertThat(linked(here)).isEqualTo(bothAccount);
        assertThat(linked(there)).isEqualTo(bothAccount);
        assertThat(linked(linkedBefore)).isEqualTo(kept);
        for (UUID none : new UUID[]{coupleA, coupleB, stranger, minor, anonymized, ended}) assertThat(linked(none)).isNull();
        assertThat(jdbc.queryForList("select c.relname::text from pg_class c where c.relnamespace = 'v139_check'::regnamespace "
                + "and c.relname in ('student', 'guardian', 'account_link') and c.relrowsecurity and c.relforcerowsecurity", String.class)).hasSize(3);
        assertThatThrownBy(() -> jdbc.update("update v139_check.student set account_id = ? where id = ?", activeAccount, coupleA)).isInstanceOf(DuplicateKeyException.class);
    }
}
