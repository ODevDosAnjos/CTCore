package br.com.ctcore.signup;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** RN-CAD-01: every attempt of an IP goes to signup_attempt (accepted or not); past the limit in the last hour the answer is 429 (D4). */
@Component
public class SignupRateLimit {
    public enum Kind { SIGNUP, COUPON, CONFIRM, PAY, TRIAL, PAY_LINK, PAY_LINK_START }

    private final JdbcClient jdbc;
    private final Clock clock;
    private final int signupMax;
    private final int couponMax;
    private final int payMax;
    private final int trialMax;
    private final int payLinkErrorMax;
    private final int payLinkStartMax;

    SignupRateLimit(@org.springframework.context.annotation.Lazy JdbcClient jdbc, Clock clock, @Value("${ctcore.security.signup.ip-max-per-hour:5}") int signupMax,
            @Value("${ctcore.security.signup.coupon-max-per-hour:30}") int couponMax,
            @Value("${ctcore.security.signup.pay-max-per-hour:20}") int payMax,
            @Value("${ctcore.security.trial.ip-max-per-hour:5}") int trialMax,
            @Value("${ctcore.security.pay-link.error-max-per-hour:30}") int payLinkErrorMax,
            @Value("${ctcore.security.pay-link.start-max-per-hour:20}") int payLinkStartMax) {
        this.jdbc = jdbc;
        this.clock = clock;
        this.signupMax = signupMax;
        this.couponMax = couponMax;
        this.payMax = payMax;
        this.trialMax = trialMax;
        this.payLinkErrorMax = payLinkErrorMax;
        this.payLinkStartMax = payLinkStartMax;
    }

    /** Records the attempt and throws 429 TOO_MANY_REQUESTS when the IP already used its quota of the last hour. */
    public void hit(String ip, Kind kind) {
        long before = used(ip, kind);
        record(ip, kind);
        refuseFrom(before, kind);
    }

    /** 429 when the quota of the last hour is used up, recording nothing: for what only counts its failures (issue 1290). */
    public void check(String ip, Kind kind) {
        refuseFrom(used(ip, kind), kind);
    }

    /** One more in the quota of the IP. Call outside a transaction that may be undone. */
    public void record(String ip, Kind kind) {
        jdbc.sql("insert into signup_attempt (ip, kind, occurred_at) values (:ip, :kind, :at)")
                .param("ip", ip).param("kind", kind.name()).param("at", now()).update();
    }

    private long used(String ip, Kind kind) {
        return jdbc.sql("select count(*) from signup_attempt where ip = :ip and kind = :kind and occurred_at > :since")
                .param("ip", ip).param("kind", kind.name()).param("since", now().minus(Duration.ofHours(1))).query(Long.class).single();
    }

    private void refuseFrom(long used, Kind kind) {
        int max = switch (kind) {
            case SIGNUP -> signupMax;
            case PAY -> payMax;
            case TRIAL -> trialMax; // RN-AEX-10 (D5)
            case PAY_LINK -> payLinkErrorMax; // RN-COB-21
            case PAY_LINK_START -> payLinkStartMax;
            default -> couponMax;
        };
        if (used >= max) {
            throw new ApiStatusException(ErrorCode.TOO_MANY_REQUESTS);
        }
    }

    private OffsetDateTime now() {
        return OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
    }
}
