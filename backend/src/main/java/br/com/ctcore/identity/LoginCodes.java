package br.com.ctcore.identity;

import br.com.ctcore.identity.LoginAttempts.Result;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * RN-ACE-30 (issue 1286): the codes by e-mail of Student and Guardian, and how many can be asked. Only the Argon2 hash of a code is stored.
 * What issues or spends one holds the account row first (account, two-step, code or ticket, trust, session). Nothing here sends e-mail.
 */
@Component
public class LoginCodes {
    static final Duration VALIDITY = Duration.ofMinutes(10);
    static final int MAX_FAILURES = 5;
    /** Requests of a code inside {@link #WINDOW} by e-mail and by IP, and by e-mail in {@link #DAY} (decision D2 of the issue). */
    static final int PER_EMAIL = 3;
    static final int PER_EMAIL_DAY = 10;
    static final int PER_IP = 20;
    static final Duration WINDOW = Duration.ofMinutes(15);
    static final Duration DAY = Duration.ofDays(1);
    private static final int EMAIL_LOCK = 128601;
    private static final int IP_LOCK = 128602;
    private static final SecureRandom RANDOM = new SecureRandom();

    /** One try already spent on the open code; {@code number} goes from 1 to {@link #MAX_FAILURES}. */
    record Attempt(UUID id, String hash, int number) {}

    private final JdbcClient jdbc;
    private final AccountTransactions accountTx;
    private final TransactionTemplate transactions;
    private final LoginAttempts attempts;
    private final PlatformStaff staff;
    private final Clock clock;

    public LoginCodes(@Lazy JdbcClient jdbc, @Lazy AccountTransactions accountTx, @Lazy PlatformTransactionManager manager,
            LoginAttempts attempts, PlatformStaff staff, Clock clock) {
        this.jdbc = jdbc;
        this.accountTx = accountTx;
        this.transactions = new TransactionTemplate(manager);
        this.attempts = attempts;
        this.staff = staff;
        this.clock = clock;
    }

    private OffsetDateTime now() {
        return OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
    }

    /** Six digits, zeros included. */
    static String digits() {
        return String.format(Locale.ROOT, "%06d", RANDOM.nextInt(1_000_000));
    }

    /**
     * One request more for this e-mail and IP, or false when a limit is full. It reads only the attempts, never the account. The locks make
     * requests at the same time count one by one.
     */
    boolean acceptRequest(String email, String ip) {
        String key = LoginAttempts.normalize(email);
        return transactions.execute(status -> {
            serialize(EMAIL_LOCK, key);
            if (ip != null) {
                serialize(IP_LOCK, ip);
            }
            if (byEmail(key, WINDOW) >= PER_EMAIL || byEmail(key, DAY) >= PER_EMAIL_DAY || ip != null && byIp(ip) >= PER_IP) {
                return false;
            }
            attempts.record(email, ip, Result.CODE_REQUEST);
            return true;
        });
    }

    private void serialize(int space, String key) {
        jdbc.sql("select pg_advisory_xact_lock(:space, hashtext(:key))").param("space", space).param("key", key).query().singleRow();
    }

    private long byEmail(String email, Duration span) {
        return jdbc.sql("select count(*) from login_attempt where email = :email and result = 'CODE_REQUEST' and occurred_at > :since")
                .param("email", email).param("since", now().minus(span)).query(Long.class).single();
    }

    private long byIp(String ip) {
        return jdbc.sql("select count(*) from login_attempt where ip = :ip and result = 'CODE_REQUEST' and occurred_at > :since")
                .param("ip", ip).param("since", now().minus(WINDOW)).query(Long.class).single();
    }

    /**
     * RN-ACE-30: an active account whose active links are all of Student or Guardian, outside the platform staff. Read every time: a code
     * asked before a promotion is worth nothing after it. Only inside the account scope.
     */
    boolean allowed(UUID accountId) {
        if (staff.role(accountId).isPresent()) {
            return false;
        }
        List<String> roles = jdbc.sql("select l.role from account_link l join account a on a.id = l.account_id "
                + "where l.account_id = :a and l.status = 'ACTIVE' and a.status = 'ACTIVE'")
                .param("a", accountId).query(String.class).list();
        return !roles.isEmpty() && roles.stream().noneMatch(r -> Role.valueOf(r).management());
    }

    private void lock(UUID accountId) {
        jdbc.sql("select id from account where id = :a for no key update").param("a", accountId).query(UUID.class).optional();
    }

    /** The code of a new request, in place of the open one; false when the account may not use a code. */
    boolean issue(UUID accountId, String codeHash) {
        return accountTx.forAccount(accountId, () -> {
            lock(accountId);
            if (!allowed(accountId)) {
                return false;
            }
            cancelOpen(accountId);
            OffsetDateTime now = now();
            jdbc.sql("insert into account_login_code (account_id, code_hash, created_at, expires_at) values (:a, :h, :now, :exp)")
                    .param("a", accountId).param("h", codeHash).param("now", now).param("exp", now.plus(VALIDITY)).update();
            return true;
        });
    }

    /**
     * Spends one try of the open code before it is compared, in one statement and its own transaction: guesses sent at the same time do not
     * share a try, and a try stays spent when what comes after is rolled back.
     */
    Optional<Attempt> reserve(UUID accountId) {
        return accountTx.forAccount(accountId, () -> jdbc.sql("update account_login_code set failed_attempts = failed_attempts + 1 "
                + "where account_id = :a and used_at is null and canceled_at is null and expires_at > :now and failed_attempts < :max "
                + "returning id, code_hash, failed_attempts")
                .param("a", accountId).param("now", now()).param("max", MAX_FAILURES)
                .query((rs, n) -> new Attempt(rs.getObject(1, UUID.class), rs.getString(2), rs.getInt(3)))
                .optional());
    }

    /** The last wrong try ends the code. */
    void cancel(UUID accountId, UUID codeId) {
        accountTx.forAccount(accountId, () -> jdbc.sql("update account_login_code set canceled_at = :now "
                + "where id = :id and account_id = :a and used_at is null and canceled_at is null")
                .param("now", now()).param("id", codeId).param("a", accountId).update());
    }

    /**
     * Spends the code once, when the account may still use it. Only inside the transaction that opens the session or the ticket, with the
     * account already locked.
     */
    boolean consume(UUID accountId, UUID codeId) {
        return allowed(accountId) && jdbc.sql("update account_login_code set used_at = :now "
                + "where id = :id and account_id = :a and used_at is null and canceled_at is null and expires_at > :now")
                .param("now", now()).param("id", codeId).param("a", accountId).update() == 1;
    }

    /** A new password or e-mail ends the code still open. Only inside the account scope, with the account already locked. */
    void cancelOpen(UUID accountId) {
        jdbc.sql("update account_login_code set canceled_at = :now where account_id = :a and used_at is null and canceled_at is null")
                .param("now", now()).param("a", accountId).update();
    }
}
