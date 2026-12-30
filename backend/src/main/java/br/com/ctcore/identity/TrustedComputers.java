package br.com.ctcore.identity;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * RN-ACE-31: the computers where the password alone is enough for 7 days. Only the SHA-256 of the code of the browser is stored.
 * Creating, using and ending the trust happen with the account row locked, always the first lock of the transaction
 * (account, two-step, ticket, trust, session), so an event that ends it and a login never pass each other.
 */
@Component
public class TrustedComputers {
    static final Duration VALIDITY = Duration.ofDays(7);

    /** RF-ACE-04: what a person may see of a trusted computer; never the code or its hash. */
    public record Item(UUID id, String device, OffsetDateTime createdAt, OffsetDateTime expiresAt, OffsetDateTime lastUsedAt, boolean current) {}

    private final JdbcClient jdbc;
    private final AccountTransactions accountTx;
    private final PlatformStaff staff;
    private final AccountAudit audit;
    private final LoginCodes codes;
    private final Clock clock;

    public TrustedComputers(@Lazy JdbcClient jdbc, @Lazy AccountTransactions accountTx, PlatformStaff staff, AccountAudit audit, LoginCodes codes,
            Clock clock) {
        this.codes = codes;
        this.jdbc = jdbc;
        this.accountTx = accountTx;
        this.staff = staff;
        this.audit = audit;
        this.clock = clock;
    }

    private OffsetDateTime now() {
        return OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
    }

    /** The platform staff has no trusted computer (RN-ACE-31); read every time, so a row left from before never counts. */
    public boolean allowed(UUID accountId) {
        return staff.role(accountId).isEmpty();
    }

    /** Locks the account row until the end of the transaction of the caller, which must have the account scope. */
    public void lock(UUID accountId) {
        jdbc.sql("select id from account where id = :a for no key update").param("a", accountId).query(UUID.class).optional();
    }

    /**
     * A new code for this browser, in place of the one it had. Empty for the platform staff. Only inside the transaction that opens the
     * session, with the account already locked.
     */
    Optional<String> trust(UUID accountId, String oldCode, String userAgent) {
        if (!allowed(accountId)) {
            return Optional.empty();
        }
        OffsetDateTime now = now();
        jdbc.sql("delete from account_trusted_computer where account_id = :a and (expires_at <= :now or code_hash = :old)")
                .param("a", accountId).param("now", now).param("old", oldCode == null ? "" : Codes.hash(oldCode)).update();
        String code = Codes.random();
        jdbc.sql("insert into account_trusted_computer (account_id, code_hash, device, created_at, expires_at) values (:a, :h, :d, :now, :exp)")
                .param("a", accountId).param("h", Codes.hash(code)).param("d", DeviceLabel.of(userAgent)).param("now", now)
                .param("exp", now.plus(VALIDITY)).update();
        return Optional.of(code);
    }

    /**
     * Whether this browser is trusted by the account, marking the use; the 7 days are not renewed. Only inside the transaction that opens
     * the session, with the account already locked.
     */
    boolean use(UUID accountId, String code) {
        if (!allowed(accountId) || !TrustedComputerCookie.wellFormed(code)) {
            return false;
        }
        return jdbc.sql("update account_trusted_computer set last_used_at = :now where account_id = :a and code_hash = :h and expires_at > :now")
                .param("now", now()).param("a", accountId).param("h", Codes.hash(code)).update() == 1;
    }

    /**
     * Ends every trust of the account and what would still open a session: the login codes by e-mail (RN-ACE-30) and the login tickets, so
     * a code screen left from before the event does not finish the login and trust the computer again. No audit: the event that calls has
     * its own.
     */
    public void revokeAll(UUID accountId) {
        accountTx.forAccount(accountId, () -> {
            lock(accountId);
            codes.cancelOpen(accountId);
            jdbc.sql("delete from account_trusted_computer where account_id = :a").param("a", accountId).update();
            return jdbc.sql("update login_ticket set used_at = :now where account_id = :a and used_at is null")
                    .param("now", now()).param("a", accountId).update();
        });
    }

    /** The live ones of the account; {@code currentCode} is the one this browser sent. */
    public List<Item> list(UUID accountId, String currentCode) {
        if (!allowed(accountId)) {
            return List.of();
        }
        String current = currentCode == null ? "" : Codes.hash(currentCode);
        return accountTx.forAccount(accountId, () -> jdbc.sql(
                "select id, device, created_at, expires_at, last_used_at, code_hash from account_trusted_computer "
                + "where account_id = :a and expires_at > :now order by created_at desc, id")
                .param("a", accountId).param("now", now())
                .query((rs, n) -> new Item(rs.getObject(1, UUID.class), rs.getString(2), rs.getObject(3, OffsetDateTime.class),
                        rs.getObject(4, OffsetDateTime.class), rs.getObject(5, OffsetDateTime.class), current.equals(rs.getString(6))))
                .list());
    }

    /** "Deixar de confiar": one computer of the own account, 404 for anything else. True when it is the one of this browser. */
    public boolean forget(UUID accountId, UUID id, String currentCode, String ip) {
        boolean current = accountTx.forAccount(accountId, () -> {
            lock(accountId);
            String hash = jdbc.sql("delete from account_trusted_computer where id = :id and account_id = :a and expires_at > :now returning code_hash")
                    .param("id", id).param("a", accountId).param("now", now()).query(String.class).optional()
                    .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            return currentCode != null && hash.equals(Codes.hash(currentCode));
        });
        audit.record(accountId, new AuditActor(AuditActor.Type.ACCOUNT, accountId, null), ip, "account.computer_untrusted");
        return current;
    }
}
