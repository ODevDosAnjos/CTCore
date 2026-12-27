package br.com.ctcore.signup;

import br.com.ctcore.organization.HolderDocument;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** RN-CAD-08: the verdict of the coupon_check function (security definer: the server never reads other organizations' data). */
@Component
class CouponCheck {
    private static final ZoneId BRASILIA = ZoneId.of("America/Sao_Paulo");

    /** {@code reason} null means valid; {@code id} is null when the coupon does not exist. */
    record Verdict(UUID id, String kind, Long value, Integer cyclesTotal, String reason) {
        boolean valid() { return reason == null; }
    }

    private final JdbcClient jdbc;
    private final Clock clock;

    CouponCheck(@org.springframework.context.annotation.Lazy JdbcClient jdbc, Clock clock) {
        this.jdbc = jdbc;
        this.clock = clock;
    }

    /** {@code document} may be blank or invalid: then only ALREADY_USED is left out. */
    Verdict check(String code, String document) {
        String digits;
        try {
            digits = HolderDocument.normalize(document);
        } catch (IllegalArgumentException e) {
            digits = null;
        }
        return jdbc.sql("select coupon_id, kind, value, cycles_total, reason from coupon_check(:code, :doc, :today)")
                .param("code", code).param("doc", digits).param("today", LocalDate.now(clock.withZone(BRASILIA)))
                .query((rs, n) -> new Verdict(rs.getObject("coupon_id", UUID.class), rs.getString("kind"), (Long) rs.getObject("value"),
                        (Integer) rs.getObject("cycles_total"), rs.getString("reason")))
                .single();
    }
}
