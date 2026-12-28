package br.com.ctcore.subscription;

import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.api.error.SecurityErrorHandlers;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * RN-ASS-08 e 14: com a assinatura Somente leitura, os perfis de gestão não gravam (portal e pagamento do aluno seguem); Suspensa, Cancelada e Encerrada bloqueiam tudo.
 * Lê a situação gravada (D5). Organização sem assinatura não sofre restrição (D3). A tela e as rotas da assinatura, a sessão e o aviso do provedor ficam liberados.
 */
public class SubscriptionGuardFilter extends OncePerRequestFilter {
    private final OrganizationTransactions transactions;
    private final JdbcClient jdbc;
    private final SecurityErrorHandlers errors;

    public SubscriptionGuardFilter(OrganizationTransactions transactions, JdbcClient jdbc, SecurityErrorHandlers errors) {
        this.transactions = transactions;
        this.jdbc = jdbc;
        this.errors = errors;
    }

    /** Decisão pura: o código de erro que barra a requisição, ou nulo. */
    static ErrorCode decide(SubscriptionSituation status, String method, boolean management, String path) {
        if (status == null || exempt(path)) return null;
        if (status.blocksAll()) return ErrorCode.SUBSCRIPTION_SUSPENDED;
        if (status.blocksWrites() && writes(method) && management) return ErrorCode.SUBSCRIPTION_READ_ONLY;
        return null;
    }

    private static boolean writes(String method) {
        return !(method.equals("GET") || method.equals("HEAD") || method.equals("OPTIONS"));
    }

    static boolean exempt(String path) {
        return path.equals("/api/v1/subscription") || path.startsWith("/api/v1/subscription/") || path.equals("/api/v1/organization/platform-terms") || path.startsWith("/api/v1/auth/") || path.startsWith("/api/v1/public/") || path.equals("/api/v1/webhooks/payments") || path.startsWith("/api/v1/simulator/")
                // RF-AJU-05 (issue 134, D6): who is blocked is who needs the support the most.
                || path.equals("/api/v1/support-tickets");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain) throws ServletException, IOException {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof AccountPrincipal who && who.organizationId() != null && !exempt(request.getRequestURI())) {
            SubscriptionSituation status = transactions.provision(who.organizationId(), () -> jdbc.sql("select status from subscription where organization_id = :o")
                    .param("o", who.organizationId()).query(String.class).optional().map(SubscriptionSituation::valueOf).orElse(null));
            // RN-PNL-02 (D8): the support reads an organization in any situation, to help with it; its writes follow the subscription.
            ErrorCode blocked = who.support() && !writes(request.getMethod()) ? null
                    : decide(status, request.getMethod(), who.role().management(), request.getRequestURI());
            if (blocked != null) {
                errors.write(request, response, blocked);
                return;
            }
        }
        chain.doFilter(request, response);
    }
}
