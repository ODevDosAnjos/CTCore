package br.com.ctcore.signup;

import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.identity.AccountMailer;
import br.com.ctcore.identity.Codes;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * RF-CAD-02: confirmation of the sign-up e-mail by link (the phone is not confirmed). One row per e-mail sent in signup_confirmation (date and IP, only the code hash);
 * a new send voids the older links; resend only 60 s after the last send, at most 3 resends, then 1 hour from the last send (D8). Unknown or expired sign-up: 404 (R7).
 */
@Component
class SignupEmailConfirmation {
    static final Duration VALIDITY = Duration.ofHours(24);
    static final Duration RESEND_WAIT = Duration.ofSeconds(60);
    static final Duration BLOCK = Duration.ofHours(1);
    static final int MAX_SENDS = 4; // 1 + 3 resends

    record Status(boolean confirmed, String emailMasked, long resendWaitSeconds, int resendsLeft) {}

    private final JdbcClient jdbc;
    private final Clock clock;
    private final AccountMailer mailer;
    private final SignupRateLimit limit;

    SignupEmailConfirmation(@org.springframework.context.annotation.Lazy JdbcClient jdbc, Clock clock, AccountMailer mailer, SignupRateLimit limit) {
        this.jdbc = jdbc;
        this.clock = clock;
        this.mailer = mailer;
        this.limit = limit;
    }

    private OffsetDateTime now() {
        return OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
    }

    private record Row(String email, boolean confirmed) {}

    private Row signup(UUID id) {
        return jdbc.sql("select email, email_confirmed_at is not null from signup where id = :id and expires_at > :now").param("id", id).param("now", now())
                .query((rs, n) -> new Row(rs.getString(1), rs.getBoolean(2))).optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
    }

    /** Voids the links sent before and sends a new one. Used by the sign-up itself (first e-mail) and by the resend. */
    void send(UUID signupId, String ip) {
        send(signupId, signup(signupId).email(), ip);
    }

    void send(UUID signupId, String email, String ip) {
        OffsetDateTime now = now();
        String code = Codes.random();
        jdbc.sql("update signup_confirmation set expires_at = :now where signup_id = :id and used_at is null and expires_at > :now").param("id", signupId).param("now", now).update();
        jdbc.sql("insert into signup_confirmation (signup_id, code_hash, sent_at, expires_at, ip) values (:id, :hash, :now, :exp, :ip)")
                .param("id", signupId).param("hash", Codes.hash(code)).param("now", now).param("exp", now.plus(VALIDITY)).param("ip", ip).update();
        mailer.signupEmail(email, code);
    }

    void resend(UUID signupId, String ip) {
        limit.hit(ip, SignupRateLimit.Kind.CONFIRM);
        Row row = signup(signupId);
        if (row.confirmed()) return;
        long wait = secondsUntilResend(signupId);
        if (wait > 0) {
            throw new ApiStatusException(ErrorCode.TOO_MANY_REQUESTS, List.of(new ApiError.Field("retryAfterSeconds", Long.toString(wait))));
        }
        send(signupId, row.email(), ip);
    }

    Status status(UUID signupId) {
        Row row = signup(signupId);
        int sends = sendsInLastHour(signupId);
        return new Status(row.confirmed(), mask(row.email()), secondsUntilResend(signupId), Math.min(3, Math.max(0, MAX_SENDS - sends)));
    }

    private record Known(UUID id, boolean confirmed, boolean open) {}

    /**
     * Opens the link: it confirms once. Any link of a sign-up already confirmed answers the same id; an expired or replaced one of a sign-up still waiting is refused
     * with the {@code signupId}, so the screen can resend. Unknown code and expired sign-up are refused the same way, without it.
     */
    UUID confirm(String code, String ip) {
        limit.hit(ip, SignupRateLimit.Kind.CONFIRM);
        if (code == null || code.isBlank()) throw new ApiStatusException(ErrorCode.CONFIRMATION_INVALID);
        OffsetDateTime now = now();
        String hash = Codes.hash(code);
        // One statement: whoever opens the same link at the same moment waits here and then reads the sign-up already confirmed.
        UUID confirmed = jdbc.sql("with used as (update signup_confirmation set used_at = :now where code_hash = :hash and used_at is null and expires_at > :now returning signup_id) "
                + "update signup s set email_confirmed_at = coalesce(s.email_confirmed_at, :now) from used where s.id = used.signup_id and s.expires_at > :now returning s.id")
                .param("now", now).param("hash", hash).query(UUID.class).optional().orElse(null);
        if (confirmed != null) return confirmed;
        Known known = jdbc.sql("select s.id, s.email_confirmed_at is not null, s.expires_at > :now from signup_confirmation c join signup s on s.id = c.signup_id where c.code_hash = :hash")
                .param("now", now).param("hash", hash).query((rs, n) -> new Known(rs.getObject(1, UUID.class), rs.getBoolean(2), rs.getBoolean(3))).optional().orElse(null);
        if (known != null && known.confirmed()) return known.id();
        throw new ApiStatusException(ErrorCode.CONFIRMATION_INVALID,
                known != null && known.open() ? List.of(new ApiError.Field("signupId", known.id().toString())) : List.of());
    }

    private OffsetDateTime lastSent(UUID signupId) {
        return jdbc.sql("select max(sent_at) from signup_confirmation where signup_id = :id").param("id", signupId).query(OffsetDateTime.class).optional().orElse(null);
    }

    private int sendsInLastHour(UUID signupId) {
        return jdbc.sql("select count(*) from signup_confirmation where signup_id = :id and sent_at > :since").param("id", signupId)
                .param("since", now().minus(BLOCK)).query(Integer.class).single();
    }

    private long secondsUntilResend(UUID signupId) {
        OffsetDateTime last = lastSent(signupId);
        if (last == null) return 0;
        OffsetDateTime at = last.plus(sendsInLastHour(signupId) >= MAX_SENDS ? BLOCK : RESEND_WAIT);
        return Math.max(0, (long) Math.ceil(Duration.between(now(), at).toMillis() / 1000.0));
    }

    static String mask(String email) {
        int at = email.indexOf('@');
        return at <= 0 ? "***" : email.charAt(0) + "***" + email.substring(at);
    }
}
