package br.com.ctcore.trial;

import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.documents.PlatformDocuments;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.integration.ChallengeVerifier;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.notification.NotificationType;
import br.com.ctcore.notification.Notifications;
import br.com.ctcore.signup.SignupRateLimit;
import br.com.ctcore.storage.FileStorage;
import br.com.ctcore.subscription.SubscriptionSituation;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RF-AEX-01: the public request of a free trial class (RN-AEX-01). It only writes a trial_request: no student, account or charge (RN-AEX-05).
 * The organization and the unit come from the address, never from the body; nothing personal is answered or logged.
 */
@Service
public class TrialRequests {
    private static final Logger LOG = LoggerFactory.getLogger(TrialRequests.class);
    private static final Pattern MOBILE = Pattern.compile("[1-9][1-9]9\\d{8}");
    private static final Set<String> PERIODS = Set.of("MORNING", "AFTERNOON", "EVENING");

    record Modality(UUID id, String name) {}

    record Page(String shortName, String organizationName, String logoUrl, String unitName, String address, String phone, boolean accepting,
            List<Modality> modalities) {}

    record Request(String contactName, String phone, Boolean forChild, String childName, Integer childAge, UUID modalityId, List<String> periods,
            String message, Boolean acceptPrivacy, String challengeToken) {}

    private record Target(UUID organizationId, UUID unitId, String shortName) {}

    private record Row(String organization, String logo, String unit, String address, String city, String phone, boolean active, boolean linkEnabled,
            int trialLimit, String subscription) {
        boolean accepting() {
            return active && linkEnabled && (subscription == null || !SubscriptionSituation.valueOf(subscription).blocksAll());
        }
    }

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Clock clock;
    private final SignupRateLimit limit;
    private final ChallengeVerifier challenge;
    private final PlatformDocuments documents;
    private final FileStorage storage;
    private final AuditService audit;
    private final Notifications notifications;

    TrialRequests(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Clock clock, SignupRateLimit limit, ChallengeVerifier challenge,
            PlatformDocuments documents, FileStorage storage, AuditService audit, Notifications notifications) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.clock = clock;
        this.limit = limit;
        this.challenge = challenge;
        this.documents = documents;
        this.storage = storage;
        this.audit = audit;
        this.notifications = notifications;
    }

    Page page(String shortName) {
        Target target = target(shortName);
        return scoped(target, () -> {
            Row row = row(target);
            return new Page(target.shortName(), row.organization(), logoUrl(row.logo()), row.unit(), address(row), row.phone(), row.accepting(),
                    row.accepting() ? modalities(target) : List.of());
        });
    }

    /** RN-AEX-10: IP limit, challenge, validation, record (the order of the sign-up). */
    void create(String shortName, Request r, String ip) {
        limit.hit(ip, SignupRateLimit.Kind.TRIAL);
        if (!challenge.verify(r.challengeToken())) {
            throw new ApiStatusException(ErrorCode.CHALLENGE_FAILED);
        }
        Target target = target(shortName);
        UUID id = UUID.randomUUID();
        Map<String, Object> notice = scoped(target, () -> save(target, id, r, ip));
        // RN-NOT-04: after the fact, outside its transaction.
        notifications.publish(target.organizationId(), target.unitId(), NotificationType.TRIAL_REQUEST, "trial_request", id, notice);
    }

    private Map<String, Object> save(Target target, UUID id, Request r, String ip) {
        Row row = row(target);
        if (!row.accepting()) throw new ApiStatusException(ErrorCode.CONFLICT);
        List<ApiError.Field> errors = new ArrayList<>();
        String name = text(r.contactName(), "contactName", errors);
        String phone = r.phone() == null ? "" : r.phone().replaceAll("\\D", "");
        if (phone.length() > 11 && phone.startsWith("55")) phone = phone.substring(2);
        if (!MOBILE.matcher(phone).matches()) errors.add(new ApiError.Field("phone", "celular inválido"));
        boolean forChild = Boolean.TRUE.equals(r.forChild());
        String childName = forChild ? text(r.childName(), "childName", errors) : null;
        Integer childAge = forChild ? r.childAge() : null;
        if (forChild && (childAge == null || childAge < 1 || childAge > 17)) errors.add(new ApiError.Field("childAge", "de 1 a 17 anos"));
        if (r.modalityId() != null && modalities(target).stream().noneMatch(m -> m.id().equals(r.modalityId()))) {
            errors.add(new ApiError.Field("modalityId", "modalidade não oferecida"));
        }
        Set<String> periods = r.periods() == null ? Set.of() : new LinkedHashSet<>(r.periods());
        if (periods.stream().anyMatch(p -> p == null || !PERIODS.contains(p))) errors.add(new ApiError.Field("periods", "período inválido"));
        String message = r.message() == null || r.message().isBlank() ? null : r.message().strip();
        if (message != null && message.length() > 500) errors.add(new ApiError.Field("message", "até 500 caracteres"));
        if (!Boolean.TRUE.equals(r.acceptPrivacy())) errors.add(new ApiError.Field("acceptPrivacy", "obrigatório"));
        if (!errors.isEmpty()) throw new ApiStatusException(ErrorCode.VALIDATION_ERROR, errors);

        // RN-AEX-02 (D3): two requests of the same phone at once must see each other.
        jdbc.sql("select pg_advisory_xact_lock(hashtextextended(:key, 0))").param("key", target.unitId() + phone).query().singleRow();
        long before = jdbc.sql("select count(*) from trial_request where organization_id = :org and unit_id = :unit and phone = :phone "
                + "and status not in ('CANCELED', 'NO_RESPONSE')").param("org", target.organizationId()).param("unit", target.unitId())
                .param("phone", phone).query(Long.class).single();
        boolean overLimit = before >= row.trialLimit();
        OffsetDateTime now = OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
        jdbc.sql("insert into trial_request (id, organization_id, unit_id, contact_name, phone, child_name, child_age, modality_id, periods, message, "
                + "source, over_limit, privacy_version, privacy_accepted_at, created_at) values (:id, :org, :unit, :name, :phone, :child, :age, :modality, "
                + "cast(:periods as text[]), :message, 'LINK', :over, :version, :now, :now)")
                .param("id", id).param("org", target.organizationId()).param("unit", target.unitId()).param("name", name).param("phone", phone)
                .param("child", childName).param("age", childAge, java.sql.Types.INTEGER).param("modality", r.modalityId(), java.sql.Types.OTHER)
                .param("periods", "{" + String.join(",", periods) + "}").param("message", message).param("over", overLimit)
                .param("version", documents.current(PlatformDocuments.Kind.PRIVACY).version()).param("now", now).update();
        // D7: nothing personal in the audit, so anonymizing (RN-AEX-09) does not have to touch it.
        Map<String, Object> after = new HashMap<>();
        after.put("source", "LINK");
        after.put("modalityId", r.modalityId());
        after.put("forChild", forChild);
        after.put("overLimit", overLimit);
        audit.record(new AuditEntry(new AuditActor(AuditActor.Type.SITE, null, null), "trial_request.created", "trial_request", id.toString(),
                target.unitId(), null, after, null, ip));
        return Map.of("name", name, "phone", phone);
    }

    private Target target(String shortName) {
        return jdbc.sql("select organization_id, unit_id, short_name from public_trial_unit(:s)").param("s", shortName)
                .query((rs, n) -> new Target(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getString(3)))
                .optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
    }

    /** The path is outside the organization scope filter, so a logged in visitor gets the same answer as anyone else. */
    private <T> T scoped(Target target, Supplier<T> work) {
        try (var ignored = OrganizationContext.open(ScopedAudit.system(target.organizationId()))) {
            return transactions.execute(work);
        }
    }

    private Row row(Target target) {
        return jdbc.sql("select o.name, o.logo_url, u.name, u.address, u.city, u.phone, u.active, s.trial_link_enabled, s.trial_limit, "
                + "(select status from subscription where organization_id = o.id) from unit u join organization o on o.id = u.organization_id "
                + "join unit_settings s on s.organization_id = u.organization_id and s.unit_id = u.id where u.organization_id = :org and u.id = :unit")
                .param("org", target.organizationId()).param("unit", target.unitId())
                .query((rs, n) -> new Row(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5), rs.getString(6),
                        rs.getBoolean(7), rs.getBoolean(8), rs.getInt(9), rs.getString(10)))
                .optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
    }

    private List<Modality> modalities(Target target) {
        return jdbc.sql("select m.id, m.name from modality m join organization_modality o on o.modality_id = m.id and o.organization_id = :org and o.active "
                + "join unit_modality u on u.modality_id = m.id and u.organization_id = :org and u.unit_id = :unit and u.offered order by m.name")
                .param("org", target.organizationId()).param("unit", target.unitId())
                .query((rs, n) -> new Modality(rs.getObject(1, UUID.class), rs.getString(2))).list();
    }

    private static String address(Row row) {
        if (row.address() == null) return row.city();
        return row.city() == null || row.address().contains(row.city()) ? row.address() : row.address() + ", " + row.city();
    }

    private String logoUrl(String path) {
        if (path == null) return null;
        try {
            return storage.readUrl(path);
        } catch (FileStorage.NotFound e) {
            LOG.warn("Organization logo file is missing from storage");
            return null;
        }
    }

    private static String text(String value, String field, List<ApiError.Field> errors) {
        String v = value == null ? "" : value.strip();
        if (v.isEmpty() || v.length() > 120) errors.add(new ApiError.Field(field, v.isEmpty() ? "obrigatório" : "até 120 caracteres"));
        return v;
    }
}
