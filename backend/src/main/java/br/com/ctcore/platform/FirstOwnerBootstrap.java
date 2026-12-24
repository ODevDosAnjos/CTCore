package br.com.ctcore.platform;

import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Clock;
import java.util.Map;
import java.util.UUID;
import javax.sql.DataSource;
import org.flywaydb.core.Flyway;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * RN-PNL-11: on start, with no active Owner, the account of the configured e-mail becomes the Owner. It writes with the Flyway (migration) data source,
 * because the runtime role only reads {@code platform_staff}: the API gets no way to create an Owner. Never logs the e-mail.
 */
@Component
public class FirstOwnerBootstrap implements ApplicationRunner {
    private static final Logger LOG = LoggerFactory.getLogger(FirstOwnerBootstrap.class);

    private record Account(UUID id, String status) {}

    private final ObjectProvider<Flyway> flyway;
    private final ObjectMapper json;
    private final Clock clock;
    private final String ownerEmail;

    public FirstOwnerBootstrap(ObjectProvider<Flyway> flyway, ObjectMapper json, Clock clock,
            @Value("${ctcore.platform.owner-email:}") String ownerEmail) {
        this.flyway = flyway;
        this.json = json;
        this.clock = clock;
        this.ownerEmail = ownerEmail;
    }

    @Override
    public void run(ApplicationArguments args) {
        run(ownerEmail);
    }

    public void run(String email) {
        String address = email == null ? "" : email.strip();
        if (address.isEmpty()) {
            return;
        }
        if (address.indexOf('@') < 1) {
            LOG.warn("first owner: the configured value is not an e-mail; nothing done");
            return;
        }
        DataSource dataSource = flyway.getObject().getConfiguration().getDataSource();
        JdbcClient jdbc = JdbcClient.create(dataSource);
        new TransactionTemplate(new DataSourceTransactionManager(dataSource)).executeWithoutResult(status -> promote(jdbc, address));
    }

    private void promote(JdbcClient jdbc, String email) {
        // Two instances starting together: the second waits and then finds the Owner.
        jdbc.sql("select pg_advisory_xact_lock(hashtext('platform.first_owner'))").query().singleRow();
        if (jdbc.sql("""
                select count(*) from platform_staff s join account a on a.id = s.account_id
                where s.role = 'OWNER' and s.active and a.status <> 'DEACTIVATED'""").query(Integer.class).single() > 0) {
            return;
        }
        Account account = jdbc.sql("select id, status from account where lower(email) = lower(:e)").param("e", email)
                .query((rs, n) -> new Account(rs.getObject(1, UUID.class), rs.getString(2))).optional().orElse(null);
        UUID id;
        if (account == null) {
            id = jdbc.sql("insert into account (email, name, status) values (:e, :n, 'ACTIVE') returning id")
                    .param("e", email).param("n", email.substring(0, email.indexOf('@'))).query(UUID.class).single();
        } else {
            id = account.id();
            // Scope read by the row-level security of account_link, in case the migration role does not bypass it.
            jdbc.sql("select set_config('app.account_id', :a, true)").param("a", id.toString()).query().singleRow();
            if (account.status().equals("DEACTIVATED")
                    || jdbc.sql("select count(*) from account_link where account_id = :a and status in ('ACTIVE', 'PENDING')")
                            .param("a", id).query(Integer.class).single() > 0) {
                // RN-PNL-10: a staff account has no organization link.
                LOG.warn("first owner: account id={} is deactivated or linked to an organization; nothing done", id);
                return;
            }
            jdbc.sql("update account set status = 'ACTIVE' where id = :a and status = 'INVITED'").param("a", id).update();
        }
        jdbc.sql("insert into platform_staff (account_id, role) values (:a, 'OWNER') "
                + "on conflict (account_id) do update set role = 'OWNER', active = true").param("a", id).update();
        new AuditService(jdbc, json, clock).record(new AuditEntry(new AuditActor(AuditActor.Type.PLATFORM_OWNER, null, "PLATFORM_OWNER"),
                "platform_staff.owner_bootstrapped", "platform_staff", id.toString(), null, null, Map.of("role", "OWNER"), null, null));
        LOG.info("first owner: account id={} is now the platform Owner", id);
    }
}
