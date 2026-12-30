package br.com.ctcore.identity;

import br.com.ctcore.identity.IdentityException.Code;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.BooleanSupplier;
import java.util.regex.Pattern;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.storage.FileStorage;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.web.util.UrlPathHelper;

/** RN-ACE-19 and RN-ACE-20: server-side sessions. Only the SHA-256 of the cookie value is stored. */
@Service
public class SessionService {
    /** RN-ACE-19: Student, Guardian and Professor; also how long their cookie lives after the browser is closed. */
    static final Duration LONG_IDLE = Duration.ofDays(30);
    static final Duration SHORT_IDLE = Duration.ofHours(12);
    /** The cookie goes again once it has less than this left, so about once a day of use. */
    private static final Duration COOKIE_RENEW_BELOW = LONG_IDLE.minusDays(1);
    static final Duration WRITE_EVERY = Duration.ofMinutes(1);
    /** RF-ACE-07: how often the use of an open session moves the last access of its link. */
    static final Duration LINK_ACCESS_EVERY = Duration.ofMinutes(15);

    /**
     * RN-ACE-19 (issue 1198): what an open screen reads by itself, on a timer, is not use and never renews the session. The server decides by the
     * route, so no page can leave a mark out. A new timed read goes in here ({@code consultaAutomatica.test.ts} in the front reminds of it).
     */
    private static final Pattern POLLED = Pattern.compile(
            "/api/v1/(notifications/unread-count|portal/shell|subscription/payments/[^/]+|portal/payments/(?!options$)[^/]+|public/charges/[^/]+)");

    /** {@code persistent}: the cookie stays after the browser is closed (RN-ACE-19). */
    public record Created(UUID accountId, String token, UUID activeLinkId, boolean persistent) {}
    public record AccountView(UUID id, String email, String name, OffsetDateTime passwordChangedAt, String phone, String photoUrl,
            java.time.LocalDate newsSeenUntil) {}
    public record LinkView(UUID id, UUID organizationId, String organizationName, String role, Set<UUID> unitIds,
            List<String> unitNames, OffsetDateTime lastAccessAt, LocalDate startsOn, List<String> studentNames) {}
    public record TwoFactorView(boolean enabled, boolean required, OffsetDateTime enabledAt, int backupCodesRemaining) {}
    public record PlatformView(String role) {}
    /** RN-PNL-02: the organization the team is looking at; {@code until} is set while the Coordinator's grant lets it write. */
    public record SupportView(UUID organizationId, String organizationName, boolean canWrite, OffsetDateTime until) {}
    public record SessionView(AccountView account, List<LinkView> links, UUID activeLinkId, TwoFactorView twoFactor, PlatformView platform,
            SupportView support) {}

    record Link(UUID id, UUID organizationId, Role role, AdminKeys keys) {}

    private record Row(UUID id, UUID accountId, UUID activeLinkId, OffsetDateTime lastUsedAt, OffsetDateTime expiresAt, String status,
            String endedReason, UUID supportOrganizationId) {}

    /** Request attribute set when the cookie belongs to a session ended by another device (401 SESSION_REPLACED). */
    public static final String REPLACED_ATTRIBUTE = SessionService.class.getName() + ".replaced";

    private final JdbcClient jdbc;
    private final AccountTransactions accountTx;
    private final Clock clock;
    private final NewAccessNotifier newAccess;
    private final TwoFactorService twoFactor;
    private final IpLocator locator;
    private final AccountAudit audit;
    private final FileStorage storage;
    private final LoginAttempts attempts;
    private final PlatformStaff staff;
    private final OrganizationTransactions organizations;
    private final TrustedComputers trusted;

    public SessionService(@Lazy JdbcClient jdbc, @Lazy AccountTransactions accountTx, Clock clock, NewAccessNotifier newAccess,
            IpLocator locator, AccountAudit audit,
            TwoFactorService twoFactor, FileStorage storage, LoginAttempts attempts, PlatformStaff staff,
            @Lazy OrganizationTransactions organizations, TrustedComputers trusted) {
        this.trusted = trusted;
        this.organizations = organizations;
        this.staff = staff;
        this.attempts = attempts;
        this.storage = storage;
        this.twoFactor = twoFactor;
        this.locator = locator;
        this.audit = audit;
        this.newAccess = newAccess;
        this.jdbc = jdbc;
        this.accountTx = accountTx;
        this.clock = clock;
    }

    private OffsetDateTime now() {
        return OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
    }

    private List<Link> activeLinks(UUID accountId) {
        return jdbc.sql("select id, organization_id, role, can_refund, can_cancel_charge, can_see_revenue from account_link "
                + "where account_id = :a and status = 'ACTIVE' order by id")
                .param("a", accountId)
                .query((rs, n) -> new Link(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), Role.valueOf(rs.getString(3)),
                        new AdminKeys(rs.getBoolean(4), rs.getBoolean(5), rs.getBoolean(6))))
                .list();
    }

    /**
     * RN-ACE-19: 30 days only for an account with links, none of them of Coordinator or Administrator, outside the platform staff. The
     * deadline follows the links of the account, not the area that is open. Only inside the account scope.
     */
    private boolean longLived(UUID accountId, List<Link> links) {
        return !links.isEmpty() && links.stream().noneMatch(l -> l.role().singleSession()) && staff.role(accountId).isEmpty();
    }

    private static Duration idle(boolean longLived) {
        return longLived ? LONG_IDLE : SHORT_IDLE;
    }

    /** For who already proved all the account asks. Fails closed with two-step on (RN-ACE-17); only AuthService.open calls it. */
    Created create(UUID accountId, String ip, String device) {
        return create(accountId, null, ip, device, () -> true);
    }

    /** {@code provenHash}: the hash the password matched (null when there is nothing to check). {@code proof}: runs in the transaction of the session. */
    Created create(UUID accountId, String provenHash, String ip, String device, BooleanSupplier proof) {
        if (twoFactor.enabled(accountId)) {
            throw new IllegalStateException("Two-step is on: a session only opens after the code");
        }
        return createAfterCode(accountId, provenHash, ip, device, proof);
    }

    /**
     * Starts a session; a single active link becomes the active one (RN-ACE-03), several leave it empty. Outside {@link #create}, only after
     * the right two-step code or on a trusted computer (RN-ACE-31). The account row stays locked until the session is saved, so whoever replaces the
     * password (RN-ACE-18) or ends a trust either is seen here or finds the session and ends it. {@code proof} runs in this same transaction,
     * after the lock; false opens nothing and returns null.
     */
    Created createAfterCode(UUID accountId, String provenHash, String ip, String device, BooleanSupplier proof) {
        int[] replaced = {0};
        Created created = accountTx.forAccount(accountId, () -> {
            if (jdbc.sql("select id from account where id = :a and status = 'ACTIVE' and (cast(:h as text) is null or password_hash = :h) for no key update")
                    .param("a", accountId).param("h", provenHash, java.sql.Types.VARCHAR).query(UUID.class).optional().isEmpty()) {
                throw new IdentityException(IdentityException.Code.INVALID_CREDENTIALS, null);
            }
            if (!proof.getAsBoolean()) {
                return null;
            }
            List<Link> links = activeLinks(accountId);
            String token = Codes.random();
            UUID active = links.size() == 1 ? links.get(0).id() : null;
            Role activeRole = links.size() == 1 ? links.get(0).role() : null;
            OffsetDateTime now = now();
            boolean persistent = longLived(accountId, links);
            UUID sessionId = jdbc.sql("insert into account_session (account_id, token_hash, active_link_id, device, ip, created_at, last_used_at, expires_at, area, cookie_until) "
                    + "values (:a, :h, :l, :d, :ip, :now, :now, :exp, :area, :cookie) returning id")
                    .param("a", accountId).param("h", Codes.hash(token)).param("l", active).param("d", device)
                    .param("ip", ip).param("now", now).param("exp", now.plus(idle(persistent))).param("area", links.isEmpty() && staff.role(accountId).isPresent() ? "PLATFORM" : areaOf(activeRole))
                    .param("cookie", persistent ? now.plus(LONG_IDLE) : null, java.sql.Types.TIMESTAMP_WITH_TIMEZONE)
                    .query(UUID.class).single();
            replaced[0] = activeRole != null && activeRole.singleSession() ? replaceManagement(accountId, sessionId, now) : 0;
            // RN-ACE-25 (D1): every session opened is a "signed in" line of the account's recent activity.
            attempts.record(emailOf(accountId), ip, device, LoginAttempts.Result.SIGNED_IN);
            jdbc.sql("update account set last_access_at = :now where id = :a").param("now", now).param("a", accountId).update();
            if (active != null) {
                touchLink(accountId, active, now, Duration.ZERO);
            }
            return new Created(accountId, token, active, persistent);
        });
        if (created == null) {
            return null;
        }
        auditReplaced(accountId, replaced[0], ip);
        newAccess.loggedIn(accountId, ip, device);
        return created;
    }

    private static String areaOf(Role role) {
        return role == null ? null : role.singleSession() ? "MANAGEMENT" : "PORTAL";
    }

    private String emailOf(UUID accountId) {
        return jdbc.sql("select email from account where id = :a").param("a", accountId).query(String.class).single();
    }

    /**
     * RN-ACE-23 (D1): ends, on the spot, the other management sessions of the account; portal and undecided ones stay.
     * RN-ACE-25 (D2): each one ended becomes a SESSION_REPLACED attempt with its device and IP, since the row may be deleted later.
     */
    private int replaceManagement(UUID accountId, UUID keepSessionId, OffsetDateTime now) {
        return jdbc.sql("with ended as (update account_session set ended_at = :now, ended_reason = 'REPLACED' "
                + "where account_id = :a and id <> :k and area = 'MANAGEMENT' and ended_at is null returning device, ip) "
                + "insert into login_attempt (email, ip, device, occurred_at, result) "
                + "select :email, ip, device, :now, 'SESSION_REPLACED' from ended")
                .param("now", now).param("a", accountId).param("k", keepSessionId)
                .param("email", LoginAttempts.normalize(emailOf(accountId))).update();
    }

    private void auditReplaced(UUID accountId, int replaced, String ip) {
        for (int i = 0; i < replaced; i++) {
            audit.record(accountId, new AuditActor(AuditActor.Type.ACCOUNT, accountId, null), ip, "account.session_replaced");
        }
    }

    /** The path is the decoded one, as the routes see it. */
    private static boolean polled(HttpServletRequest request) {
        return request != null && "GET".equals(request.getMethod())
                && POLLED.matcher(UrlPathHelper.defaultInstance.getPathWithinApplication(request)).matches();
    }

    /** The principal of a valid session, renewing it (write at most once a minute, never for a {@link #POLLED} read); empty when unknown, expired or inactive. */
    public Optional<AccountPrincipal> authenticate(String token) {
        return authenticate(token, null);
    }

    /** Same, flagging {@code request} when the session was ended by another device, so the 401 can say so. */
    public Optional<AccountPrincipal> authenticate(String token, HttpServletRequest request) {
        Row s = jdbc.sql("select s.id, s.account_id, s.active_link_id, s.last_used_at, s.expires_at, a.status, s.ended_reason, s.support_organization_id "
                + "from account_session s join account a on a.id = s.account_id where s.token_hash = :h")
                .param("h", Codes.hash(token))
                .query((rs, n) -> new Row(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class), rs.getObject(3, UUID.class),
                        rs.getObject(4, OffsetDateTime.class), rs.getObject(5, OffsetDateTime.class), rs.getString(6), rs.getString(7),
                        rs.getObject(8, UUID.class)))
                .optional().orElse(null);
        if (s == null) {
            return Optional.empty();
        }
        if (s.endedReason() != null) {
            if (request != null) {
                request.setAttribute(REPLACED_ATTRIBUTE, true);
            }
            return Optional.empty();
        }
        OffsetDateTime now = now();
        if (!s.expiresAt().isAfter(now) || !s.status().equals("ACTIVE")) {
            jdbc.sql("delete from account_session where id = :id").param("id", s.id()).update();
            return Optional.empty();
        }
        AccountPrincipal principal = accountTx.forAccount(s.accountId(), () -> {
            List<Link> links = activeLinks(s.accountId());
            boolean longLived = longLived(s.accountId(), links);
            // RN-ACE-19: the links of this moment rule. A deadline written as 30 days does not outlive a promotion, whatever made it.
            if (!longLived && !s.lastUsedAt().isAfter(now.minus(SHORT_IDLE))) {
                jdbc.sql("delete from account_session where id = :id").param("id", s.id()).update();
                return null;
            }
            if (!s.lastUsedAt().plus(WRITE_EVERY).isAfter(now) && !polled(request)) {
                jdbc.sql("update account_session set last_used_at = :now, expires_at = :exp where id = :id")
                        .param("now", now).param("exp", now.plus(idle(longLived))).param("id", s.id()).update();
                // Inside the renewal on purpose: a request that does not renew the session is not an access either.
                if (s.activeLinkId() != null) {
                    touchLink(s.accountId(), s.activeLinkId(), now, LINK_ACCESS_EVERY);
                }
            }
            Link active = links.stream().filter(l -> l.id().equals(s.activeLinkId())).findFirst().orElse(null);
            Set<UUID> units = active == null ? Set.of() : unitsOf(active.id());
            return new AccountPrincipal(s.accountId(), s.id(), active == null ? null : active.id(),
                    active == null ? null : active.organizationId(), active == null ? null : active.role(), units, false,
                    active == null ? AdminKeys.NONE : active.keys());
        });
        if (principal == null) {
            return Optional.empty();
        }
        return Optional.of(principal.organizationId() == null && s.supportOrganizationId() != null && staff.role(s.accountId()).isPresent()
                ? supportPrincipal(s.accountId(), s.id(), s.supportOrganizationId()) : principal);
    }

    /**
     * RN-ACE-19: whether the cookie of this session has to go again, and with which life: true for 30 days, false for one that ends with the
     * browser, empty when the one the browser holds is still right. Writes what it answers, so two calls do not both send it.
     */
    public Optional<Boolean> cookieRenewal(UUID accountId, UUID sessionId) {
        return accountTx.forAccount(accountId, () -> {
            boolean persistent = longLived(accountId, activeLinks(accountId));
            OffsetDateTime now = now();
            int changed = persistent
                    ? jdbc.sql("update account_session set cookie_until = :until where id = :id and account_id = :a and (cookie_until is null or cookie_until < :below)")
                            .param("until", now.plus(LONG_IDLE)).param("below", now.plus(COOKIE_RENEW_BELOW))
                            .param("id", sessionId).param("a", accountId).update()
                    : jdbc.sql("update account_session set cookie_until = null where id = :id and account_id = :a and cookie_until is not null")
                            .param("id", sessionId).param("a", accountId).update();
            return changed == 1 ? Optional.of(persistent) : Optional.<Boolean>empty();
        });
    }

    /** RN-PNL-02 (D1): the reach of the Coordinator, every unit, only of the organization the team entered. No link is created. */
    private AccountPrincipal supportPrincipal(UUID accountId, UUID sessionId, UUID organizationId) {
        Set<UUID> units = organizations.provision(organizationId, () -> new HashSet<>(jdbc.sql("select id from unit where organization_id = :o")
                .param("o", organizationId).query(UUID.class).list()));
        return new AccountPrincipal(accountId, sessionId, null, organizationId, Role.COORDINATOR, units, true);
    }

    /** The view of the current session: in support mode it carries one link that stands for the organization, so the front builds the management area. */
    public SessionView view(AccountPrincipal who) {
        SessionView view = view(who.accountId(), who.activeLinkId());
        if (!who.support()) {
            return view;
        }
        UUID org = who.organizationId();
        return organizations.provision(org, () -> {
            String name = organizationName(org);
            Set<UUID> units = new HashSet<>();
            List<String> unitNames = jdbc.sql("select id, name from unit where organization_id = :o order by name").param("o", org)
                    .query((rs, n) -> {
                        units.add(rs.getObject(1, UUID.class));
                        return rs.getString(2);
                    }).list();
            OffsetDateTime until = jdbc.sql("select expires_at from support_grant where organization_id = :o and ended_at is null and expires_at > :now")
                    .param("o", org).param("now", now()).query(OffsetDateTime.class).optional().orElse(null);
            // The organization id stands for the link that does not exist.
            LinkView link = new LinkView(org, org, name, Role.COORDINATOR.name(), units, unitNames, null, null, List.of());
            return new SessionView(view.account(), List.of(link), org, view.twoFactor(), view.platform(), new SupportView(org, name, until != null, until));
        });
    }

    /**
     * RF-ACE-07: the last access of an active link, written at most once per {@code every}. It is the last write of its transaction and skips a locked row, so
     * it never waits for (nor deadlocks with) whoever is changing the link; the next use writes it.
     */
    private void touchLink(UUID accountId, UUID linkId, OffsetDateTime now, Duration every) {
        jdbc.sql("update account_link set last_access_at = :now where id = (select id from account_link where id = :l and account_id = :a and status = 'ACTIVE' "
                + "and (last_access_at is null or last_access_at <= :before) for no key update skip locked)")
                .param("now", now).param("before", now.minus(every)).param("l", linkId).param("a", accountId).update();
    }

    private Set<UUID> unitsOf(UUID linkId) {
        return new HashSet<>(jdbc.sql("select unit_id from account_link_unit where link_id = :l").param("l", linkId)
                .query(UUID.class).list());
    }

    private List<String> unitNames(UUID linkId) {
        return jdbc.sql("select u.name from account_link_unit lu join unit u on u.id = lu.unit_id where lu.link_id = :l order by u.name")
                .param("l", linkId).query(String.class).list();
    }

    private OffsetDateTime lastAccessAt(UUID linkId) {
        return jdbc.sql("select last_access_at from account_link where id = :l").param("l", linkId)
                .query(OffsetDateTime.class).optional().orElse(null);
    }

    private LocalDate startsOn(UUID linkId) {
        return jdbc.sql("select starts_on from account_link where id = :l").param("l", linkId)
                .query(LocalDate.class).optional().orElse(null);
    }

    /** RF-ACE-05: only the names of the students this account is guardian of, through its own link (RLS of V61). */
    private List<String> studentNames(UUID accountId, UUID linkId) {
        return jdbc.sql("select s.name from account_link l "
                + "join guardian g on g.organization_id = l.organization_id and g.account_id = l.account_id "
                + "join student_guardian sg on sg.organization_id = g.organization_id and sg.guardian_id = g.id "
                + "join student s on s.organization_id = sg.organization_id and s.id = sg.student_id "
                + "where l.id = :l and l.account_id = :a order by s.name_key, s.id")
                .param("l", linkId).param("a", accountId).query(String.class).list();
    }

    private String organizationName(UUID organizationId) {
        return jdbc.sql("select name from organization where id = :o").param("o", organizationId).query(String.class).single();
    }

    /** Account, active links and the active one, for the front to decide where to go (RN-ACE-16). */
    public SessionView view(UUID accountId, UUID activeLinkId) {
        return accountTx.forAccount(accountId, () -> {
            AccountView account = jdbc.sql("select id, email, name, password_changed_at, phone, photo, news_seen_until from account where id = :a").param("a", accountId)
                    .query((rs, n) -> {
                        String photo = rs.getString(6);
                        return new AccountView(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3), rs.getObject(4, OffsetDateTime.class),
                                rs.getString(5), photo == null ? null : storage.accountFileUrl(accountId, photo),
                                rs.getObject(7, java.time.LocalDate.class));
                    }).single();
            OffsetDateTime enabledAt = twoFactor.enabledAt(accountId);
            List<LinkView> links = activeLinks(accountId).stream()
                    .map(l -> new LinkView(l.id(), l.organizationId(), organizationName(l.organizationId()), l.role().name(), unitsOf(l.id()),
                            unitNames(l.id()), lastAccessAt(l.id()), startsOn(l.id()),
                            l.role() == Role.GUARDIAN ? studentNames(accountId, l.id()) : List.of())).toList();
            return new SessionView(account, links, activeLinkId,
                    new TwoFactorView(enabledAt != null, twoFactor.requiredFor(accountId), enabledAt,
                            enabledAt == null ? 0 : twoFactor.backupCodesRemaining(accountId)),
                    staff.role(accountId).map(PlatformView::new).orElse(null), null);
        });
    }

    /** PUT /session/link: only an active link of the same account; anything else is a 404 and nothing changes. */
    public void selectLink(UUID accountId, UUID sessionId, UUID linkId, String ip) {
        int replaced = accountTx.forAccount(accountId, () -> {
            Role role = activeLinks(accountId).stream().filter(l -> l.id().equals(linkId)).map(Link::role).findFirst()
                    .orElseThrow(() -> new IdentityException(Code.LINK_NOT_FOUND, null));
            jdbc.sql("update account_session set active_link_id = :l, area = :area where id = :s and account_id = :a")
                    .param("l", linkId).param("area", areaOf(role)).param("s", sessionId).param("a", accountId).update();
            int ended = role.singleSession() ? replaceManagement(accountId, sessionId, now()) : 0;
            touchLink(accountId, linkId, now(), Duration.ZERO);
            return ended;
        });
        auditReplaced(accountId, replaced, ip);
    }

    public void end(UUID sessionId) {
        jdbc.sql("delete from account_session where id = :id").param("id", sessionId).update();
    }

    /**
     * Ends the sessions of the account, all of them or all but {@code except}; the caller audits it. Every trusted computer of the account
     * ends with them, this one too (RN-ACE-31), in the transaction of the caller when it has one.
     */
    public void endAll(UUID accountId, UUID except) {
        accountTx.forAccount(accountId, () -> {
            trusted.revokeAll(accountId); // first: it locks the account
            return jdbc.sql("delete from account_session where account_id = :a and (cast(:x as uuid) is null or id <> cast(:x as uuid))")
                    .param("a", accountId).param("x", except).update();
        });
    }

    /** RF-ACE-04: what a person may see of a session; never the token, its hash or the IP (D9). */
    public record SessionItem(UUID id, String device, String city, OffsetDateTime createdAt, OffsetDateTime lastUsedAt, boolean current) {}

    /** Live sessions of the account only (account_session has no RLS: the filter by account is the barrier). */
    public List<SessionItem> list(UUID accountId, UUID currentId) {
        boolean longLived = accountTx.forAccount(accountId, () -> longLived(accountId, activeLinks(accountId)));
        OffsetDateTime now = now();
        return jdbc.sql("select id, device, ip, created_at, last_used_at from account_session "
                + "where account_id = :a and expires_at > :now and ended_at is null and (:long or last_used_at > :used) order by last_used_at desc, id")
                .param("a", accountId).param("now", now).param("long", longLived).param("used", now.minus(SHORT_IDLE))
                .query((rs, n) -> {
                    String ip = rs.getString(3);
                    UUID id = rs.getObject(1, UUID.class);
                    return new SessionItem(id, DeviceLabel.of(rs.getString(2)),
                            ip == null ? null : locator.city(ip).orElse(null),
                            rs.getObject(4, OffsetDateTime.class), rs.getObject(5, OffsetDateTime.class), id.equals(currentId));
                }).list();
    }

    /** Ends another session of the account: 409 for the current one (D7), 404 for anything that is not the account's. */
    public void endOne(UUID accountId, UUID id, UUID currentId, String ip) {
        if (id.equals(currentId)) {
            throw new IdentityException(Code.SESSION_CURRENT, null);
        }
        accountTx.forAccount(accountId, () -> {
            // RN-ACE-31: whoever ends a session wants that device out, and a session does not say which trust is its own. A 404 undoes it.
            trusted.revokeAll(accountId);
            boolean longLived = longLived(accountId, activeLinks(accountId));
            OffsetDateTime now = now();
            int ended = jdbc.sql("delete from account_session where id = :id and account_id = :a and expires_at > :now and ended_at is null "
                    + "and (:long or last_used_at > :used)")
                    .param("id", id).param("a", accountId).param("now", now).param("long", longLived).param("used", now.minus(SHORT_IDLE)).update();
            if (ended == 0) {
                throw new IdentityException(Code.SESSION_NOT_FOUND, null);
            }
            return null;
        });
        audit.record(accountId, new AuditActor(AuditActor.Type.ACCOUNT, accountId, null), ip, "account.session_ended");
    }

    /** Ends every other session of the account and keeps the current one. */
    public void endOthers(UUID accountId, UUID currentId, String ip) {
        endAll(accountId, currentId);
        audit.record(accountId, new AuditActor(AuditActor.Type.ACCOUNT, accountId, null), ip, "account.sessions_ended");
    }

    /**
     * RN-ACE-20: after a management link ends, the account without any other one loses every session. {@code ended} is the role of that
     * link: the Professor is not a management for the session (RN-ACE-23), so it does not hold the sessions of a Coordinator or
     * Administrator that left.
     */
    public boolean endAllIfNoManagement(UUID accountId, Role ended) {
        return accountTx.forAccount(accountId, () -> {
            if (activeLinks(accountId).stream().anyMatch(l -> ended.singleSession() ? l.role().singleSession() : l.role().management())) {
                return false;
            }
            endAll(accountId, null);
            return true;
        });
    }
}
