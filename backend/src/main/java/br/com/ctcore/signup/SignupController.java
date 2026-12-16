package br.com.ctcore.signup;

import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** RF-CAD-01: public routes of the sign-up (listed in SecurityConfig). Nothing personal is returned. */
@RestController
@RequestMapping("/api/v1/public/signup")
class SignupController {
    record CouponRequest(String code, String document) {}
    record Modality(UUID id, String name) {}
    record Options(List<Modality> modalities, List<String> sources) {}
    record CouponAnswer(boolean valid, String kind, Long value, Integer cyclesTotal, String reason) {}

    private final Signup signup;
    private final SignupRateLimit limit;
    private final CouponCheck coupons;
    private final JdbcClient jdbc;

    SignupController(Signup signup, SignupRateLimit limit, CouponCheck coupons, @org.springframework.context.annotation.Lazy JdbcClient jdbc) {
        this.signup = signup;
        this.limit = limit;
        this.coupons = coupons;
        this.jdbc = jdbc;
    }

    @GetMapping("/options")
    Options options() {
        return new Options(jdbc.sql("select id, name from modality order by name").query((rs, n) -> new Modality(rs.getObject(1, UUID.class), rs.getString(2))).list(),
                Signup.SOURCES);
    }

    @PostMapping("/coupon-check")
    CouponAnswer couponCheck(@RequestBody CouponRequest r, HttpServletRequest request) {
        limit.hit(request.getRemoteAddr(), SignupRateLimit.Kind.COUPON);
        if (r == null || r.code() == null || r.code().isBlank()) {
            throw new ApiStatusException(ErrorCode.VALIDATION_ERROR, List.of(new ApiError.Field("code", "obrigatório")));
        }
        var v = coupons.check(r.code(), r.document());
        return v.valid() ? new CouponAnswer(true, v.kind(), v.value(), v.cyclesTotal(), null) : new CouponAnswer(false, null, null, null, v.reason());
    }

    @PostMapping
    ResponseEntity<Map<String, UUID>> create(@RequestBody Signup.Request r, HttpServletRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("signupId", signup.create(r, request.getRemoteAddr())));
    }
}
