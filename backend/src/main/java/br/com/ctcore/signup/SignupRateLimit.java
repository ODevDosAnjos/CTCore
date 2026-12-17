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
class SignupRateLimit {
    enum Kind { SIGNUP, COUPON, CONFIRM, PAY }

    private final JdbcClient jdbc;
    private final Clock clock;
    private final int signupMax;
    private final int couponMax;
    private final int payMax;

    SignupRateLimit(@org.springframework.context.annotation.Lazy JdbcClient jdbc, Clock clock, @Value("${ctcore.security.signup.ip-max-per-hour:5}") int signupMax,
            @Value("${ctcore.security.signup.coupon-max-per-hour:30}") int couponMax,
            @Value("${ctcore.security.signup.pay-max-per-hour:20}") int payMax) {
        this.jdbc = jdbc;
        this.clock = clock;
        this.signupMax = signupMax;
        this.couponMax = couponMax;
        this.payMax = payMax;
    }

    /** Records the attempt and throws 429 TOO_MANY_REQUESTS when the IP already used its quota of the last hour. */
    void hit(String ip, Kind kind) {
        OffsetDateTime now = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
        long before = jdbc.sql("select count(*) from signup_attempt where ip = :ip and kind = :kind and occurred_at > :since")
                .param("ip", ip).param("kind", kind.name()).param("since", now.minus(Duration.ofHours(1))).query(Long.class).single();
        jdbc.sql("insert into signup_attempt (ip, kind, occurred_at) values (:ip, :kind, :at)")
                .param("ip", ip).param("kind", kind.name()).param("at", now).update();
        if (before >= (kind == Kind.SIGNUP ? signupMax : kind == Kind.PAY ? payMax : couponMax)) {
            throw new ApiStatusException(ErrorCode.TOO_MANY_REQUESTS);
        }
    }
}
