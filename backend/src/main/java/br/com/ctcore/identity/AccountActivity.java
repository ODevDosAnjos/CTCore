package br.com.ctcore.identity;

import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RN-ACE-25 (issue 631): the accesses of the session's own account in the last 30 days. {@code login_attempt} has no row-level
 * security and only keeps the e-mail, so the filter is the account's current e-mail since it is its own (D3, same rule as
 * {@link AccountDataExport}). Never the whole IP.
 */
@Service
public class AccountActivity {
    static final Duration WINDOW = Duration.ofDays(30);
    static final int LIMIT = 20;

    public record Item(OffsetDateTime at, String result, String device, String city, String ip) {}

    private record Owner(String email, OffsetDateTime since) {}

    private final JdbcClient jdbc;
    private final AccountTransactions accountTx;
    private final IpLocator locator;
    private final Clock clock;

    public AccountActivity(@Lazy JdbcClient jdbc, @Lazy AccountTransactions accountTx, IpLocator locator, Clock clock) {
        this.jdbc = jdbc;
        this.accountTx = accountTx;
        this.locator = locator;
        this.clock = clock;
    }

    public List<Item> list(UUID accountId) {
        OffsetDateTime from = OffsetDateTime.ofInstant(clock.instant().minus(WINDOW), ZoneOffset.UTC);
        return accountTx.forAccount(accountId, () -> {
            // greatest() skips the null of an account that never changed its e-mail.
            Owner owner = jdbc.sql("select a.email, greatest(a.created_at, "
                    + "(select max(c.used_at) from account_email_change c where c.account_id = a.id)) from account a where a.id = :a")
                    .param("a", accountId)
                    .query((rs, n) -> new Owner(rs.getString(1), rs.getObject(2, OffsetDateTime.class))).single();
            OffsetDateTime since = owner.since().isAfter(from) ? owner.since() : from;
            return jdbc.sql("select occurred_at, result, device, ip from login_attempt where email = :e and occurred_at >= :since "
                    + "and result in ('SIGNED_IN', 'WRONG_PASSWORD', 'WRONG_CODE', 'WRONG_EMAIL_CODE', 'LOCKED', 'SESSION_REPLACED') "
                    + "order by occurred_at desc, id desc limit :limit")
                    .param("e", LoginAttempts.normalize(owner.email())).param("since", since).param("limit", LIMIT)
                    .query((rs, n) -> {
                        String ip = rs.getString(4);
                        return new Item(rs.getObject(1, OffsetDateTime.class), rs.getString(2), DeviceLabel.of(rs.getString(3)),
                                ip == null ? null : locator.city(ip).orElse(null), AccountDataExport.mask(ip));
                    }).list();
        });
    }
}
