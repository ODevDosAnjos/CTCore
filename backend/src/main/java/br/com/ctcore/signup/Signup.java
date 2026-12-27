package br.com.ctcore.signup;

import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.identity.AccountService;
import br.com.ctcore.identity.PasswordPolicy;
import br.com.ctcore.integration.ChallengeVerifier;
import br.com.ctcore.organization.HolderDocument;
import java.time.Clock;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

/**
 * RF-CAD-01: step 1 of the organization sign-up. Keeps a pending sign-up (nothing of an organization exists until the payment, RN-CAD-04).
 * Order: IP limit, challenge, validation, document, coupon, record. The answer never tells a new e-mail from one that already has an account (RN-CAD-03).
 */
@Component
class Signup {
    static final List<String> SOURCES = List.of("INDICATION", "INSTAGRAM", "GOOGLE", "EVENT", "OTHER");
    private static final Set<String> UFS = Set.of("AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI",
            "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO");
    private static final Pattern MOBILE = Pattern.compile("[1-9][1-9]9\\d{8}");
    private static final Pattern EMAIL = Pattern.compile("[^@\\s]+@[^@\\s]+\\.[^@\\s]+");

    record Request(String academyName, String document, String responsibleName, String email, String phone, String password, String studentsRange,
            List<UUID> modalityIds, String city, String uf, String source, String couponCode, Boolean confirmDuplicate, String challengeToken) {}

    private final JdbcClient jdbc;
    private final Clock clock;
    private final SignupRateLimit limit;
    private final ChallengeVerifier challenge;
    private final PasswordPolicy policy;
    private final PasswordEncoder encoder;
    private final AccountService accounts;
    private final CouponCheck coupons;
    private final SignupEmailConfirmation confirmation;

    Signup(@org.springframework.context.annotation.Lazy JdbcClient jdbc, Clock clock, SignupRateLimit limit, ChallengeVerifier challenge, PasswordPolicy policy, PasswordEncoder encoder,
            AccountService accounts, CouponCheck coupons, SignupEmailConfirmation confirmation) {
        this.jdbc = jdbc;
        this.clock = clock;
        this.limit = limit;
        this.challenge = challenge;
        this.policy = policy;
        this.encoder = encoder;
        this.accounts = accounts;
        this.coupons = coupons;
        this.confirmation = confirmation;
    }

    UUID create(Request r, String ip) {
        limit.hit(ip, SignupRateLimit.Kind.SIGNUP);
        if (!challenge.verify(r.challengeToken())) {
            throw new ApiStatusException(ErrorCode.CHALLENGE_FAILED);
        }
        List<ApiError.Field> errors = new ArrayList<>();
        String name = text(r.academyName(), 120, "academyName", errors);
        String responsible = text(r.responsibleName(), 120, "responsibleName", errors);
        String city = text(r.city(), 80, "city", errors);
        String document = null;
        try {
            document = HolderDocument.normalize(r.document());
        } catch (IllegalArgumentException e) {
            errors.add(new ApiError.Field("document", e.getMessage()));
        }
        if (r.document() == null || r.document().isBlank()) errors.add(new ApiError.Field("document", "obrigatório"));
        String email = r.email() == null ? "" : r.email().strip();
        if (email.length() > 254 || !EMAIL.matcher(email).matches()) errors.add(new ApiError.Field("email", "e-mail inválido"));
        String phone = digits(r.phone());
        if (!MOBILE.matcher(phone).matches()) errors.add(new ApiError.Field("phone", "celular inválido"));
        if (r.uf() == null || !UFS.contains(r.uf())) errors.add(new ApiError.Field("uf", "UF inválida"));
        if (r.source() == null || !SOURCES.contains(r.source())) errors.add(new ApiError.Field("source", "informe como conheceu"));
        String range = r.studentsRange() == null || r.studentsRange().isBlank() ? null : r.studentsRange().strip();
        if (range != null && range.length() > 20) errors.add(new ApiError.Field("studentsRange", "valor inválido"));
        List<UUID> modalities = r.modalityIds() == null ? List.of() : r.modalityIds().stream().distinct().toList();
        if (modalities.isEmpty() || jdbc.sql("select count(*) from modality where id = any(cast(:ids as uuid[]))").param("ids", pgArray(modalities))
                .query(Long.class).single() != modalities.size()) {
            errors.add(new ApiError.Field("modalityIds", "escolha ao menos uma modalidade"));
        }
        if (!errors.isEmpty()) throw new ApiStatusException(ErrorCode.VALIDATION_ERROR, errors);
        var violation = policy.check(r.password());
        if (violation != null) {
            throw new ApiStatusException(violation == PasswordPolicy.Violation.LEAKED ? ErrorCode.PASSWORD_LEAKED : ErrorCode.PASSWORD_WEAK);
        }

        var known = jdbc.sql("select organization_exists, prior_refund from signup_lookup(:doc)").param("doc", document)
                .query((rs, n) -> new boolean[] {rs.getBoolean(1), rs.getBoolean(2)}).single();
        boolean confirmed = Boolean.TRUE.equals(r.confirmDuplicate());
        if (known[0] && !confirmed) throw new ApiStatusException(ErrorCode.SIGNUP_DOCUMENT_EXISTS);

        UUID couponId = null;
        if (r.couponCode() != null && !r.couponCode().isBlank()) {
            var verdict = coupons.check(r.couponCode(), document);
            if (!verdict.valid()) {
                throw new ApiStatusException(ErrorCode.COUPON_INVALID, List.of(new ApiError.Field("couponCode", verdict.reason())));
            }
            couponId = verdict.id();
        }

        // RN-CAD-03: the account of the e-mail is reused untouched. An account with a password keeps it and the typed one is dropped; without one, the hash waits for the
        // activation. The hash is always computed, so the time of the answer does not tell the cases apart.
        UUID accountId = accounts.find(email).orElse(null);
        String hash = encoder.encode(r.password());
        boolean keepsPassword = accountId != null && accounts.hasPassword(accountId);
        UUID id = UUID.randomUUID();
        OffsetDateTime now = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
        jdbc.sql("insert into signup (id, academy_name, holder_document, responsible_name, email, phone, password_hash, account_id, students_range, "
                + "modality_ids, city, uf, source, coupon_id, duplicate_confirmed, prior_refund, ip, created_at, expires_at) "
                + "values (:id, :name, :doc, :resp, :email, :phone, :hash, :account, :range, cast(:mods as uuid[]), :city, :uf, :source, :coupon, :dup, :refund, :ip, :now, :exp)")
                .param("id", id).param("name", name).param("doc", document).param("resp", responsible).param("email", email).param("phone", phone)
                .param("hash", keepsPassword ? null : hash).param("account", accountId).param("range", range)
                .param("mods", pgArray(modalities)).param("city", city).param("uf", r.uf()).param("source", r.source()).param("coupon", couponId)
                .param("dup", known[0]).param("refund", known[1]).param("ip", ip).param("now", now).param("exp", now.plus(Duration.ofDays(7))).update();
        confirmation.send(id, email, ip);
        return id;
    }

    private static String text(String value, int max, String field, List<ApiError.Field> errors) {
        String v = value == null ? "" : value.strip();
        if (v.isEmpty() || v.length() > max) errors.add(new ApiError.Field(field, v.isEmpty() ? "obrigatório" : "até " + max + " caracteres"));
        return v;
    }

    private static String digits(String raw) {
        String d = raw == null ? "" : raw.replaceAll("\\D", "");
        return d.length() > 11 && d.startsWith("55") ? d.substring(2) : d;
    }

    private static String pgArray(List<UUID> ids) {
        return "{" + String.join(",", ids.stream().map(UUID::toString).toList()) + "}";
    }
}
