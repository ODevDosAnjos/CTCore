package br.com.ctcore.config;

import br.com.ctcore.billing.PayLinks;
import java.net.URI;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.Collection;
import java.util.TreeSet;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.ApplicationContextInitializer;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.core.SpringProperties;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;

/**
 * Issue 1195: outside the {@code local} profile the application does not start with a development value or with a database role that ignores RLS.
 * It runs before any bean, so before any migration, and names every variable to fix at once. It never shows a value, nor anything about it.
 */
public class EnvironmentGuard implements ApplicationContextInitializer<ConfigurableApplicationContext> {
    private static final Logger LOG = LoggerFactory.getLogger(EnvironmentGuard.class);

    /** Issue 1290: the fixed value of the local profile and of the tests (32 letters "a"), refused everywhere else. */
    static final String LOCAL_PAYMENT_LINK_KEY = "YWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWE=";

    interface RoleCheck {
        boolean ignoresRls(String url, String user, String password) throws SQLException;
    }

    @Override
    public void initialize(ConfigurableApplicationContext context) {
        // Image build (#956): this mode loads the classes and exits before serving, with no variable and no database.
        if ("onRefresh".equals(SpringProperties.getProperty("spring.context.exit"))) return;
        check(context.getEnvironment(), EnvironmentGuard::ignoresRls);
    }

    static void check(Environment env, RoleCheck role) {
        if (env.acceptsProfiles(Profiles.of("local"))) return;
        Collection<String> wrong = problems(env, role);
        if (wrong.isEmpty()) return;
        String message = "Variáveis ausentes ou com valor que só serve ao desenvolvimento: " + String.join(", ", wrong) + ". Ver \"Variáveis obrigatórias\" no README.";
        // Staging has only fictitious data and stays up. Copied to production, this variable makes the seed refuse the database, and the start stops there.
        if ("homologacao".equals(env.getProperty("ctcore.seed.mode"))) {
            LOG.error("{} A homologação sobe assim mesmo; a produção não subiria.", message);
            return;
        }
        throw new IllegalStateException(message);
    }

    /** Names only. The role is read last, and only when nothing else is wrong with the database variables. */
    private static Collection<String> problems(Environment env, RoleCheck role) {
        TreeSet<String> wrong = new TreeSet<>();
        String url = text(env, "spring.datasource.url"), user = text(env, "spring.datasource.username"), password = text(env, "spring.datasource.password");
        if (local(url.replaceFirst("^jdbc:", ""))) wrong.add("DB_HOST");
        if (user.isEmpty() || user.equals(text(env, "spring.flyway.user"))) wrong.add("DB_RUNTIME_USER");
        if (password.isEmpty() || password.equals("ctcore_app_dev")) wrong.add("DB_RUNTIME_PASSWORD");
        if (wrong.isEmpty()) {
            try {
                if (role.ignoresRls(url, user, password)) wrong.add("DB_RUNTIME_USER (papel com superusuário ou BYPASSRLS)");
            } catch (SQLException e) {
                wrong.add("DB_HOST, DB_RUNTIME_USER ou DB_RUNTIME_PASSWORD (a conexão falhou, e sem ela não dá para conferir o papel)");
            }
        }

        String migration = text(env, "spring.flyway.password");
        if (migration.isEmpty() || migration.equals("ctcore_dev")) wrong.add("DB_MIGRATION_PASSWORD");
        String app = text(env, "ctcore.app.base-url");
        if (!app.startsWith("https://") || local(app)) wrong.add("APP_BASE_URL");
        if (local(text(env, "ctcore.storage.endpoint"))) wrong.add("STORAGE_ENDPOINT");
        String access = text(env, "ctcore.storage.access-key"), secret = text(env, "ctcore.storage.secret-key");
        if (access.isEmpty() || access.equals("dev")) wrong.add("STORAGE_ACCESS_KEY");
        if (secret.isEmpty() || secret.equals("dev-secret")) wrong.add("STORAGE_SECRET_KEY");
        if (text(env, "ctcore.security.two-factor-key").isEmpty()) wrong.add("TWO_FACTOR_ENCRYPTION_KEY");
        if (!usablePaymentLinkKey(text(env, "ctcore.security.payment-link-key"))) wrong.add("PAYMENT_LINK_KEY");
        return wrong;
    }

    private static boolean usablePaymentLinkKey(String value) {
        if (value.isEmpty() || value.equals(LOCAL_PAYMENT_LINK_KEY)) return false;
        try {
            PayLinks.key(value);
            return true;
        } catch (IllegalStateException e) {
            return false;
        }
    }

    private static String text(Environment env, String key) {
        return env.getProperty(key, "").strip();
    }

    /** This machine, or an address that cannot be read. */
    private static boolean local(String address) {
        String host;
        try {
            host = URI.create(address).getHost();
        } catch (IllegalArgumentException e) {
            return true;
        }
        return host == null || host.equalsIgnoreCase("localhost") || host.startsWith("127.") || host.equals("0.0.0.0") || host.equals("[::1]")
                || host.equalsIgnoreCase("host.docker.internal");
    }

    static boolean ignoresRls(String url, String user, String password) throws SQLException {
        try (Connection c = DriverManager.getConnection(url, user, password); Statement s = c.createStatement();
             ResultSet rs = s.executeQuery("select rolsuper or rolbypassrls from pg_roles where rolname = current_user")) {
            return !rs.next() || rs.getBoolean(1);
        }
    }
}
