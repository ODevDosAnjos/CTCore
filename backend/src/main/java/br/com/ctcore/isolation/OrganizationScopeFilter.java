package br.com.ctcore.isolation;

import br.com.ctcore.api.error.SecurityErrorHandlers;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

public class OrganizationScopeFilter extends OncePerRequestFilter {
    private final SecurityErrorHandlers errors;
    private final OrganizationTransactions transactions;
    private final JdbcClient jdbc;

    public OrganizationScopeFilter(SecurityErrorHandlers errors, OrganizationTransactions transactions, JdbcClient jdbc) {
        this.errors = errors;
        this.transactions = transactions;
        this.jdbc = jdbc;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        var authentication = SecurityContextHolder.getContext().getAuthentication();
        String path = request.getRequestURI().substring(request.getContextPath().length());
        if (!path.startsWith("/api/v1/") || authentication == null
                || !authentication.isAuthenticated() || authentication instanceof AnonymousAuthenticationToken) {
            chain.doFilter(request, response);
            return;
        }
        // Rotas de conta (/auth) valem para a conta da sessão e conferem a própria conta; não abrem contexto de organização.
        // /permissions também: quem não tem vínculo ativo ou é de portal recebe tudo NONE (200), não 403; a rota decide pelo principal.
        // O aviso do provedor de pagamento é sem sessão (RN-PAG-10): quem chega com uma sessão é tratado como sem ela.
        // /public/ (#1196) é de quem está fora: a sessão, se houver, não conta, e a rota não lê nem grava nada na organização dela.
        // /client-errors (RNF-61) vale para qualquer conta, com ou sem vínculo, e não toca dado de organização.
        // /portal/account-deletion (#118) também é da conta: ela abre o escopo de cada organização ligada, na mesma transação.
        if (path.startsWith("/api/v1/auth/") || path.equals("/api/v1/portal/account-deletion") || path.equals("/api/v1/permissions") || path.equals("/api/v1/client-errors") || path.startsWith("/api/v1/public/") || path.startsWith("/api/v1/platform/") || path.equals("/api/v1/webhooks/payments") || path.startsWith("/api/v1/simulator/")) {
            chain.doFilter(request, response);
            return;
        }
        if (!(authentication.getPrincipal() instanceof OrganizationPrincipal principal)) {
            errors.handle(request, response, new AccessDeniedException("Organization scope required"));
            return;
        }
        OrganizationContext context;
        try {
            context = OrganizationContext.open(principal);
        } catch (AccessDeniedException denied) {
            errors.handle(request, response, denied);
            return;
        }
        try (context) {
            if (principal.unitId() != null && !transactions.execute(() -> jdbc.sql(
                    "select exists(select 1 from unit where organization_id = :org and id = :unit)")
                    .param("org", OrganizationContext.organizationId()).param("unit", principal.unitId())
                    .query(Boolean.class).single())) {
                errors.handle(request, response, new AccessDeniedException("Invalid unit scope"));
                return;
            }
            chain.doFilter(request, response);
        }
    }
}
