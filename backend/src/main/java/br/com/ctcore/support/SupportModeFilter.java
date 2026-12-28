package br.com.ctcore.support;

import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.api.error.SecurityErrorHandlers;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.audit.SupportWrite;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.PlatformStaff;
import br.com.ctcore.isolation.OrganizationTransactions;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.util.UrlPathHelper;

/**
 * RN-PNL-02 and RN-PNL-03: acts only on a support session. The server is the barrier: without the Coordinator's grant nothing is written, each write
 * needs a reason, the acts of authority are never the support's, and every new path read and every accepted write go to the organization's audit.
 */
public class SupportModeFilter extends OncePerRequestFilter {
    public static final String REASON_HEADER = "X-Support-Reason";
    static final int REASON_MIN = 3, REASON_MAX = 500;

    /** D4: never written by the support, grant or not. The notifications are personal and the support has no link to hold them. */
    private static final Pattern FORBIDDEN_WRITE = Pattern.compile("/api/v1/(support-access|support-tickets|subscription|notifications)(/.*)?"
            + "|/api/v1/organization/(platform-terms|coordination-transfer)"
            + "|/api/v1/units/[^/]+/deactivation|/api/v1/students/[^/]+/anonymization"
            + "|/api/v1/users/coordinator-appointment"); // RN-ORG-07: would give the support a link of its own
    private static final Pattern DISCONNECT = Pattern.compile("/api/v1/payment-accounts/[^/]+/connection");
    /** D4: data leaving the system. */
    private static final Pattern EXPORT = Pattern.compile("/api/v1/audit/export|/api/v1/students/[^/]+/data-export");

    private final OrganizationTransactions transactions;
    private final JdbcClient jdbc;
    private final SecurityErrorHandlers errors;
    private final AuditService audit;
    private final PlatformStaff staff;
    private final SupportAccess access;

    public SupportModeFilter(OrganizationTransactions transactions, JdbcClient jdbc, SecurityErrorHandlers errors, AuditService audit,
            PlatformStaff staff, SupportAccess access) {
        this.transactions = transactions;
        this.jdbc = jdbc;
        this.errors = errors;
        this.audit = audit;
        this.staff = staff;
        this.access = access;
    }

    /** Routes of the person's own account, of the team or of nobody: they reach no organization. */
    static boolean outside(String path) {
        return !path.startsWith("/api/v1/") || path.startsWith("/api/v1/auth/") || path.startsWith("/api/v1/public/") || path.startsWith("/api/v1/platform/")
                || path.startsWith("/api/v1/simulator/") || path.equals("/api/v1/permissions") || path.equals("/api/v1/client-errors")
                || path.equals("/api/v1/webhooks/payments");
    }

    static boolean writes(String method) {
        return !(method.equals("GET") || method.equals("HEAD") || method.equals("OPTIONS"));
    }

    static boolean forbidden(String method, String path) {
        if (!writes(method)) return EXPORT.matcher(path).matches();
        return FORBIDDEN_WRITE.matcher(path).matches() || (method.equals("DELETE") && DISCONNECT.matcher(path).matches());
    }

    /** The reason of the header (URL encoded), or null when missing or outside 3 to 500 characters. */
    static String reason(String header) {
        if (header == null) return null;
        String text;
        try {
            text = URLDecoder.decode(header, StandardCharsets.UTF_8).strip();
        } catch (IllegalArgumentException e) {
            return null;
        }
        return text.length() < REASON_MIN || text.length() > REASON_MAX ? null : text;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain) throws ServletException, IOException {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        // The decoded path, as the routes see it: an encoded letter does not get around the lists above.
        String path = UrlPathHelper.defaultInstance.getPathWithinApplication(request);
        if (auth == null || !(auth.getPrincipal() instanceof AccountPrincipal who) || !who.support() || outside(path)) {
            chain.doFilter(request, response);
            return;
        }
        String method = request.getMethod();
        if (forbidden(method, path)) {
            errors.write(request, response, ErrorCode.SUPPORT_ACTION_FORBIDDEN);
            return;
        }
        if (!writes(method)) {
            chain.doFilter(request, response);
            if (method.equals("GET") && response.getStatus() < 400) viewed(who, path, request.getRemoteAddr());
            return;
        }
        if (!access.active(who.organizationId())) {
            errors.write(request, response, ErrorCode.SUPPORT_ACCESS_REQUIRED);
            return;
        }
        String reason = reason(request.getHeader(REASON_HEADER));
        if (reason == null) {
            errors.write(request, response, ErrorCode.SUPPORT_REASON_REQUIRED);
            return;
        }
        AuditActor actor = staff.actor(who);
        try (var ignored = SupportWrite.open(actor, reason)) {
            chain.doFilter(request, response);
        }
        if (response.getStatus() < 400) {
            transactions.execute(() -> {
                record(actor, "support.changed", path, Map.of("httpMethod", method, "path", path), reason, request.getRemoteAddr());
                return null;
            });
        }
    }

    /** D5: each path once per entry. ponytail: two parallel first reads may record twice; a unique index if that ever bothers. */
    private void viewed(AccountPrincipal who, String path, String ip) {
        transactions.execute(() -> {
            boolean seen = jdbc.sql("select exists (select 1 from audit_log a join account_session s on s.id = :s "
                    + "where a.organization_id = :o and a.action = 'support.viewed' and a.actor_id = :a and a.entity_id = :p and a.occurred_at >= s.support_since)")
                    .param("s", who.sessionId()).param("o", who.organizationId()).param("a", who.accountId()).param("p", path).query(Boolean.class).single();
            if (!seen) record(staff.actor(who), "support.viewed", path, Map.of("path", path), null, ip);
            return null;
        });
    }

    private void record(AuditActor actor, String action, String path, Map<String, Object> after, String reason, String ip) {
        audit.record(new AuditEntry(actor, action, "support", path, null, null, after, reason, ip));
    }
}
