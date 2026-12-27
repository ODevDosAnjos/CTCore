package br.com.ctcore.seed;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.db.PostgresIT;
import br.com.ctcore.db.Privileges;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Stream;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

/** #671: recriação automática do banco de homologação. Cada caso usa um banco novo, de dono sem superusuário. */
class HomologationSeedIT extends PostgresIT {
    static final Path SEED = Path.of("..", "infra", "seed");
    static final Path DECLARE = Path.of("..", "infra", "scripts", "declarar-homologacao.sql");
    static final String OWNER = "seed_owner", OWNER_PWD = "synthetic_owner";
    static final String ORG1 = "md5('ctcore-seed-org-1')::uuid";
    static final AtomicInteger N = new AtomicInteger();

    @Autowired ApplicationContext ctx;

    @BeforeAll
    static void owner() {
        adminJdbc().execute("create role " + OWNER + " login password '" + OWNER_PWD + "' nosuperuser nobypassrls");
    }

    /** Banco novo cujo dono é o papel sem superusuário; o papel da API recebe só os privilégios padrão de CRUD. */
    record Db(String name) {
        String url() { return POSTGRES.getJdbcUrl().replaceFirst("/[^/?]+(\\?|$)", "/" + name + "$1"); }

        /** Superusuário no banco do teste: ignora a RLS, para conferir o que ficou gravado. */
        JdbcTemplate admin() {
            return new JdbcTemplate(new DriverManagerDataSource(url(), POSTGRES.getUsername(), POSTGRES.getPassword()));
        }

        Flyway flyway() {
            return Flyway.configure().dataSource(url(), OWNER, OWNER_PWD).locations("classpath:db/migration").cleanDisabled(false).load();
        }

        /** Só até a versão dada, como o banco de uma publicação anterior. */
        Flyway flywayUpTo(String version) {
            return Flyway.configure().configuration(flyway().getConfiguration()).target(version).load();
        }

        void asOwner(String sql) throws Exception {
            try (Connection c = DriverManager.getConnection(url(), OWNER, OWNER_PWD); Statement s = c.createStatement()) {
                s.execute(sql);
            }
        }

        HomologationSeed seed(Path dir, String env) { return new HomologationSeed(flyway(), dir, "ctcore_app", env); }

        Connection app() throws Exception { return DriverManager.getConnection(url(), "ctcore_app", "synthetic_runtime"); }
    }

    /** Banco declarado de homologação, com o mesmo arquivo que a hospedagem usa. */
    static Db newDb() throws Exception {
        Db db = undeclaredDb();
        db.asOwner(Files.readString(DECLARE));
        return db;
    }

    static Db undeclaredDb() throws Exception {
        String name = "seed_it_" + N.incrementAndGet();
        adminJdbc().execute("create database " + name + " owner " + OWNER);
        Db db = new Db(name);
        db.admin().execute("grant usage on schema public to ctcore_app");
        try (Connection c = DriverManager.getConnection(db.url(), OWNER, OWNER_PWD); Statement s = c.createStatement()) {
            s.execute("alter default privileges in schema public grant select, insert, update, delete on tables to ctcore_app");
        }
        return db;
    }

    static int forced(JdbcTemplate j) {
        return j.queryForObject("select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relforcerowsecurity", Integer.class);
    }

    static String state(JdbcTemplate j) {
        return j.queryForObject("select coalesce(max(hash), '') from ctcore_seed_state", String.class);
    }

    static Path copySeed(Path to) throws IOException {
        try (Stream<Path> s = Files.list(SEED)) {
            for (Path f : s.toList()) Files.copy(f, to.resolve(f.getFileName()), StandardCopyOption.REPLACE_EXISTING);
        }
        return to;
    }

    @Test
    @DisplayName("CA1: sem a variável o bean do seed não existe e nada é apagado")
    void offByDefault() {
        adminJdbc().execute("create table if not exists ca1_marker (id int)");
        adminJdbc().update("insert into ca1_marker values (1)");
        assertThat(ctx.containsBean("homologationSeedStrategy")).isFalse();
        assertThat(adminJdbc().queryForObject("select count(*) from ca1_marker", Integer.class)).isEqualTo(1);
        adminJdbc().execute("drop table ca1_marker");
    }

    @Test
    @DisplayName("CA2: ctcore.env=production no banco ou CTCORE_ENV=production: erro e nada apagado, mesmo com a declaração")
    void refusesProduction() throws Exception {
        Db db = newDb();
        db.flyway().migrate();
        db.admin().execute("create table marker (id int)");
        db.admin().execute("alter database " + db.name() + " set ctcore.env = 'production'");
        assertThatThrownBy(() -> db.seed(SEED, null).run()).isInstanceOf(IllegalStateException.class).hasMessageContaining("marcado como produção");
        db.admin().execute("alter database " + db.name() + " reset ctcore.env");
        assertThatThrownBy(() -> db.seed(SEED, "production").run()).isInstanceOf(IllegalStateException.class).hasMessageContaining("marcado como produção");
        assertThat(db.admin().queryForObject("select to_regclass('public.marker') is not null", Boolean.class)).isTrue();
        assertThat(db.admin().queryForObject("select to_regclass('public.ctcore_seed_state') is null", Boolean.class)).isTrue();
    }

    /** Banco migrado com uma organização dentro: é o que uma produção teria a perder. */
    private static Db withOrganization(Db db) {
        db.flyway().migrate();
        db.admin().update("insert into organization (id, name) values (md5('real')::uuid, 'Academia Sintética')");
        return db;
    }

    private static void assertRefusedAndUntouched(Db db) {
        var before = Privileges.snapshot(db.admin());
        Integer migrations = db.admin().queryForObject("select count(*) from flyway_schema_history", Integer.class);
        assertThatThrownBy(() -> db.seed(SEED, null).run()).isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("não se declara de homologação").hasMessageContaining("declarar-homologacao.sql");
        assertThat(db.admin().queryForList("select name from organization", String.class)).containsExactly("Academia Sintética");
        assertThat(db.admin().queryForObject("select count(*) from account", Integer.class)).isZero();
        assertThat(db.admin().queryForObject("select count(*) from flyway_schema_history", Integer.class)).isEqualTo(migrations);
        assertThat(Privileges.snapshot(db.admin())).isEqualTo(before);
    }

    @Test
    @DisplayName("#1195 CA3: banco com dados de uma organização e sem declaração: recusa antes de apagar ou gravar, e não se declara sozinho")
    void refusesUndeclared() throws Exception {
        Db db = withOrganization(undeclaredDb());
        assertRefusedAndUntouched(db);
        assertThat(db.admin().queryForObject("select to_regclass('public.ctcore_seed_state') is null", Boolean.class)).isTrue();
        assertThat(db.admin().queryForObject("select to_regnamespace('ctcore_meta') is null", Boolean.class)).isTrue();

        db.asOwner("create table ctcore_seed_state (hash text not null)"); // histórico vazio não prova nada
        assertRefusedAndUntouched(db);
    }

    @Test
    @DisplayName("#1195 CA3: banco vazio e sem declaração também é recusado, sem migrar")
    void refusesEmptyUndeclared() throws Exception {
        Db db = undeclaredDb();
        assertThatThrownBy(() -> db.seed(SEED, null).run()).isInstanceOf(IllegalStateException.class).hasMessageContaining("não se declara");
        assertThat(db.admin().queryForObject("select count(*) from pg_tables where schemaname not in ('pg_catalog', 'information_schema')", Integer.class)).isZero();
    }

    @Test
    @DisplayName("#1195 CA4: declaração vazia, de outro ambiente ou dupla é recusada, mesmo com histórico do seed")
    void refusesOtherDeclarations() throws Exception {
        Db db = withOrganization(newDb());
        db.asOwner("create table ctcore_seed_state (hash text not null); insert into ctcore_seed_state values ('antigo')");
        db.asOwner("insert into ctcore_meta.environment values ('producao')");
        assertRefusedAndUntouched(db);
        db.asOwner("delete from ctcore_meta.environment where name = 'homologacao'");
        assertRefusedAndUntouched(db);
        db.asOwner("delete from ctcore_meta.environment");
        assertRefusedAndUntouched(db);
    }

    @Test
    @DisplayName("#1195 CA5: banco que o seed já recriou é reconhecido pelo histórico; nem a API nem as migrações criam a declaração")
    void acceptsHistory() throws Exception {
        Db db = withOrganization(undeclaredDb());
        db.asOwner("create table ctcore_seed_state (hash text not null, applied_at timestamptz not null default now()); insert into ctcore_seed_state (hash) values ('antigo')");
        db.seed(SEED, null).run();
        assertThat(db.admin().queryForObject("select count(*) from organization where name = 'Academia Sintética'", Integer.class)).isZero();
        assertThat(state(db.admin())).isNotEqualTo("antigo").isNotEmpty();
        assertThat(db.admin().queryForObject("select to_regnamespace('ctcore_meta') is null", Boolean.class)).isTrue();
    }

    @Test
    @DisplayName("#1195 CA6: em banco declarado, a recriação que falhou no meio roda de novo com o arquivo corrigido")
    void retriesAfterFailure(@TempDir Path tmp) throws Exception {
        Db db = newDb();
        Path dir = copySeed(tmp);
        Path broken = Files.writeString(dir.resolve("99-erro.sql"), "select 1/0;", StandardCharsets.UTF_8);
        assertThatThrownBy(() -> db.seed(dir, null).run()).isInstanceOf(IllegalStateException.class);
        Files.delete(broken);
        db.seed(dir, null).run();
        assertThat(state(db.admin())).isNotEmpty();
        assertThat(db.admin().queryForList("select name from ctcore_meta.environment", String.class)).containsExactly("homologacao");
    }

    @Test
    @DisplayName("#1195 CA11: recriado uma ou mais vezes, o banco tem exatamente as permissões de um banco só migrado")
    void samePrivilegesAsMigrated(@TempDir Path tmp) throws Exception {
        Db migrated = newDb();
        migrated.flyway().migrate();
        var expected = Privileges.snapshot(migrated.admin());
        assertThat(expected).contains("column signup.activated_at: ctcore_app UPDATE", "relation trial_request: ctcore_app SELECT",
                "function purge_expired_audit(uuid,timestamp with time zone): ctcore_app EXECUTE").doesNotContain("relation signup: ctcore_app UPDATE");

        Db db = newDb();
        db.flywayUpTo("132").migrate(); // trial_request (V133) nasce na mesma subida que recria o banco
        db.seed(SEED, null).run();
        assertThat(Privileges.snapshot(db.admin())).isEqualTo(expected);

        // de novo, com as permissões padrão frouxas demais e uma permissão a mais dada à mão
        db.asOwner("alter default privileges in schema public grant all on tables to ctcore_app");
        db.asOwner("grant all on audit_log to ctcore_app");
        Path dir = copySeed(tmp);
        Files.writeString(dir.resolve("01-organizacoes.sql"), "\n-- alterado\n", StandardOpenOption.APPEND);
        db.seed(dir, null).run();
        assertThat(Privileges.snapshot(db.admin())).isEqualTo(expected);

        // e sem permissão padrão nenhuma
        db.asOwner("alter default privileges in schema public revoke all on tables from ctcore_app");
        Files.writeString(dir.resolve("01-organizacoes.sql"), "\n-- alterado de novo\n", StandardOpenOption.APPEND);
        db.seed(dir, null).run();
        assertThat(Privileges.snapshot(db.admin())).isEqualTo(expected);
    }

    @Test
    @DisplayName("CA3: seed antigo e linhas extras somem; entram o seed novo e as 7 contas")
    void recreatesFromOldSeed() throws Exception {
        Db db = newDb();
        db.flyway().migrate();
        db.admin().update("insert into organization_feature (organization_id, feature_key, enabled) values (" + ORG1 + ", 'online-payments', false)");
        db.admin().update("insert into organization_feature (organization_id, feature_key, enabled) values (md5('outra')::uuid, 'extra', true)");
        db.seed(SEED, null).run();
        JdbcTemplate j = db.admin();
        assertThat(j.queryForObject("select count(*) from organization_feature where feature_key = 'extra'", Integer.class)).isZero();
        assertThat(j.queryForObject("select enabled from organization_feature where organization_id = " + ORG1 + " and feature_key = 'online-payments'", Boolean.class)).isTrue();
        assertThat(j.queryForObject("select count(*) from account where email in ('admin@ctcore.test','coordenador@ctcore.test','professor@ctcore.test',"
                + "'aluno@ctcore.test','responsavel@ctcore.test','multiplo@ctcore.test')", Integer.class)).isEqualTo(6);
        assertThat(j.queryForObject("select count(*) from account where email like '%@ctcore.test'", Integer.class)).isGreaterThanOrEqualTo(7);
    }

    @Test
    @DisplayName("CA4: mesmo hash na segunda subida não recria")
    void sameHashDoesNothing() throws Exception {
        Db db = newDb();
        db.seed(SEED, null).run();
        db.admin().update("insert into organization_feature (organization_id, feature_key, enabled) values (md5('depois')::uuid, 'depois', true)");
        db.seed(SEED, null).run();
        assertThat(db.admin().queryForObject("select count(*) from organization_feature where feature_key = 'depois'", Integer.class)).isEqualTo(1);
    }

    @Test
    @DisplayName("CA5: arquivo alterado recria e grava o hash novo; só um -local.sql não muda o hash")
    void hashChange(@TempDir Path tmp) throws Exception {
        Path dir = copySeed(tmp);
        Db db = newDb();
        db.seed(dir, null).run();
        String first = state(db.admin());
        db.admin().update("insert into organization_feature (organization_id, feature_key, enabled) values (md5('depois')::uuid, 'depois', true)");

        Path local = dir.resolve("25-duas-etapas-local.sql");
        Files.writeString(local, "\n-- alterado\n", StandardOpenOption.APPEND);
        db.seed(dir, null).run();
        assertThat(state(db.admin())).isEqualTo(first);
        assertThat(db.admin().queryForObject("select count(*) from organization_feature where feature_key = 'depois'", Integer.class)).isEqualTo(1);

        Path any = Files.list(dir).filter(p -> !p.toString().endsWith("-local.sql")).sorted().findFirst().orElseThrow();
        Files.writeString(any, "\n-- alterado\n", StandardCharsets.UTF_8, StandardOpenOption.APPEND);
        db.seed(dir, null).run();
        assertThat(state(db.admin())).isNotEqualTo(first);
        assertThat(db.admin().queryForObject("select count(*) from organization_feature where feature_key = 'depois'", Integer.class)).isZero();
    }

    @Test
    @DisplayName("CA6: dono sem superusuário com FORCE aplica, devolve o FORCE e a API lê pela RLS sem privilégio novo")
    void ownerWithForce(@TempDir Path tmp) throws Exception {
        Db db = newDb();
        db.flyway().migrate();
        int before = forced(db.admin());
        assertThat(before).isPositive();
        db.seed(SEED, null).run();
        assertThat(forced(db.admin())).isEqualTo(before);
        try (Connection c = db.app()) {
            c.setAutoCommit(false);
            try (Statement s = c.createStatement()) {
                s.execute("select set_config('app.organization_id', md5('ctcore-seed-org-1'), true), set_config('app.scope_initialized', 'true', true)");
                var rs = s.executeQuery("select count(*) from unit");
                rs.next();
                assertThat(rs.getInt(1)).isPositive();
                assertThatThrownBy(() -> s.executeQuery("select * from ctcore_seed_state")).hasMessageContaining("permission denied");
            }
            c.rollback();
        }
        // privilégio retirado da API continua retirado depois de nova recriação
        db.admin().execute("revoke delete on student from ctcore_app");
        Path dir = copySeed(tmp);
        Files.writeString(dir.resolve("01-organizacoes.sql"), "\n-- alterado\n", StandardOpenOption.APPEND);
        db.seed(dir, null).run();
        assertThat(db.admin().queryForObject("select has_table_privilege('ctcore_app', 'student', 'delete')", Boolean.class)).isFalse();
        assertThat(db.admin().queryForObject("select has_table_privilege('ctcore_app', 'student', 'select')", Boolean.class)).isTrue();
    }

    @Test
    @DisplayName("CA7: erro num arquivo desfaz a transação e o FORCE continua")
    void failureRollsBack(@TempDir Path tmp) throws Exception {
        Db db = newDb();
        db.flyway().migrate();
        int before = forced(db.admin());
        Path dir = copySeed(tmp);
        Files.writeString(dir.resolve("99-erro.sql"), "select 1/0;", StandardCharsets.UTF_8);
        assertThatThrownBy(() -> db.seed(dir, null).run()).isInstanceOf(IllegalStateException.class);
        assertThat(forced(db.admin())).isEqualTo(before);
        assertThat(db.admin().queryForObject("select count(*) from organization_feature", Integer.class)).isZero();
        assertThat(db.admin().queryForObject("select to_regclass('public.ctcore_seed_state') is null", Boolean.class)).isTrue();
    }

    @Test
    @DisplayName("CA8: com a trava em outro processo, espera e aplica uma vez só")
    void waitsForLock() throws Exception {
        Db db = newDb();
        try (Connection other = DriverManager.getConnection(db.url(), OWNER, OWNER_PWD); Statement s = other.createStatement()) {
            s.execute("select pg_advisory_lock(" + HomologationSeed.LOCK_KEY + ")");
            CompletableFuture<Void> run = CompletableFuture.runAsync(() -> db.seed(SEED, null).run());
            Thread.sleep(1500);
            assertThat(run).isNotDone();
            s.execute("select pg_advisory_unlock(" + HomologationSeed.LOCK_KEY + ")");
            run.get(120, TimeUnit.SECONDS);
        }
        assertThat(db.admin().queryForObject("select count(*) from ctcore_seed_state", Integer.class)).isEqualTo(1);
        assertThat(db.admin().queryForObject("select count(*) from organization_feature", Integer.class)).isPositive();
    }

    @Test
    @DisplayName("#1196 CA8: com dono sem superusuário nem BYPASSRLS, as funções da fila de e-mails alcançam todas as organizações e a API sem contexto, nenhuma")
    void emailFunctionsWithPlainOwner() throws Exception {
        Db db = newDb();
        db.flyway().migrate();
        db.admin().update("insert into organization (id, name) values (md5('fila')::uuid, 'Org')");
        db.admin().update("insert into email_message (id, organization_id, to_email, template, subject, status, next_attempt_at) "
                + "values (md5('msg')::uuid, md5('fila')::uuid, 'a@fila.example', 'PASSWORD_CHANGED', 's', 'PENDING', timestamptz '2026-01-01 00:00:00Z')");
        db.admin().update("insert into email_message (organization_id, to_email, template, subject, status, created_at) "
                + "values (md5('fila')::uuid, 'velha@fila.example', 'PASSWORD_CHANGED', 's', 'SENT', timestamptz '2020-01-01 00:00:00Z')");
        try (Connection c = db.app(); Statement s = c.createStatement()) {
            assertThat(one(s, "select count(*)::text from email_message")).isEqualTo("0");
            assertThat(one(s, "select string_agg((organization_id = md5('fila')::uuid)::text, ',') from email_messages_due(timestamptz '2026-01-02 00:00:00Z', 50)")).isEqualTo("true");
            assertThat(one(s, "select (email_message_organization(md5('msg')::uuid) = md5('fila')::uuid)::text")).isEqualTo("true");
            assertThat(one(s, "select email_queue_pending()::text")).isEqualTo("1");
            assertThat(one(s, "select purge_email_messages(timestamptz '2025-01-01 00:00:00Z', timestamptz '2025-01-01 00:00:00Z')::text")).isEqualTo("1");
        }
        assertThat(db.admin().queryForList("select to_email from email_message", String.class)).containsExactly("a@fila.example");
    }

    private static String one(Statement s, String sql) throws Exception {
        try (var rs = s.executeQuery(sql)) {
            rs.next();
            return rs.getString(1);
        }
    }
}
