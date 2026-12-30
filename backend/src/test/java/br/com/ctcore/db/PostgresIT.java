package br.com.ctcore.db;

import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;

/** Base dos testes de integração: PostgreSQL 16 real (Testcontainers), um contêiner para toda a execução. */
@SpringBootTest
public abstract class PostgresIT {

    /**
     * Dados em memória: cada {@code truncate ... cascade} recria os arquivos de quase todas as tabelas, e em disco a suíte passava do tempo do
     * CI (issue 701).
     */
    public static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16.4-alpine")
            .withTmpFs(java.util.Map.of("/var/lib/postgresql/data", "rw"));

    /**
     * {@code initSql} das migrações num schema à parte: funções antigas com {@code search_path = public} seriam validadas contra o public já
     * migrado, que não tem mais as colunas removidas depois (V118).
     */
    public static final String SIDE_SCHEMA = "set check_function_bodies = off";

    static {
        POSTGRES.start();
        adminJdbc().execute("create role ctcore_app login password 'synthetic_runtime' nosuperuser nobypassrls");
        adminJdbc().execute("grant usage on schema public to ctcore_app");
        adminJdbc().execute("alter default privileges in schema public grant select, insert, update, delete on tables to ctcore_app");
    }

    public static org.springframework.jdbc.core.JdbcTemplate adminJdbc() {
        return new org.springframework.jdbc.core.JdbcTemplate(new org.springframework.jdbc.datasource.DriverManagerDataSource(
                POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword()));
    }

    @DynamicPropertySource
    static void datasource(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", () -> "ctcore_app");
        registry.add("spring.datasource.password", () -> "synthetic_runtime");
        registry.add("spring.datasource.hikari.maximum-pool-size", () -> "1");
        registry.add("spring.flyway.url", POSTGRES::getJdbcUrl);
        registry.add("spring.flyway.user", POSTGRES::getUsername);
        registry.add("spring.flyway.password", POSTGRES::getPassword);
    }

    /**
     * Limpeza por {@code truncate ... cascade}: leva junto toda tabela que referencie as raízes, sem depender de ordem.
     * O cascade chega a {@code audit_log}, que é append-only (gatilho de truncate): desligado só durante a limpeza.
     */
    public static void truncateCascade(org.springframework.jdbc.core.JdbcTemplate jdbc, String... tables) {
        jdbc.execute("alter table audit_log disable trigger user");
        try {
            jdbc.execute("truncate table " + String.join(", ", tables) + " cascade");
        } finally {
            jdbc.execute("alter table audit_log enable trigger user");
        }
    }

    /**
     * Limpeza total: as duas raízes e as tabelas sem chave estrangeira para elas. O catálogo das migrações
     * ({@code modality}, {@code modality_default_level}, {@code modality_style}, {@code subscription_price}) não é alcançado pelo cascade (issue 701).
     */
    public static void truncateAll() {
        truncateCascade(adminJdbc(), "organization", "account", "admin_seat_log", "coupon", "daily_task_run", "funnel_event",
                "login_attempt", "organization_feature", "platform_feature", "platform_notice", "release_note", "signup_attempt");
    }

    /** Gestor com conta (duas etapas ligadas), vínculo ativo e unidades reais, para os testes que dependem de quem recebe notificação (#84). */
    public static br.com.ctcore.identity.AccountPrincipal linked(java.util.UUID orgId, br.com.ctcore.identity.Role role, String emailPrefix, java.util.UUID... units) {
        java.util.UUID account = java.util.UUID.randomUUID(), link = java.util.UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Pessoa Sintética', 'ACTIVE')", account, emailPrefix + account + "@example.com");
        adminJdbc().update("insert into account_two_factor (account_id, secret_encrypted, enabled_at) values (?, 'x', now())", account);
        adminJdbc().update("insert into account_link (id, account_id, organization_id, role, status) values (?, ?, ?, ?, 'ACTIVE')", link, account, orgId, role.name());
        for (java.util.UUID unit : units) {
            adminJdbc().update("insert into account_link_unit (link_id, organization_id, unit_id) values (?, ?, ?)", link, orgId, unit);
        }
        return new br.com.ctcore.identity.AccountPrincipal(account, java.util.UUID.randomUUID(), link, orgId, role, java.util.Set.of(units));
    }
}
