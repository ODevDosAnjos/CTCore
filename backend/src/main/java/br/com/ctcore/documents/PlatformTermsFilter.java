package br.com.ctcore.documents;

import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.api.error.SecurityErrorHandlers;
import br.com.ctcore.identity.AccountPrincipal;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

/** RF-PNL-07 (D5): com aceite pendente, as rotas da organização respondem 403 ao Coordenador; a conta, o que é público e o próprio aceite seguem. */
public class PlatformTermsFilter extends OncePerRequestFilter {
    private final PlatformTerms terms;
    private final SecurityErrorHandlers errors;

    public PlatformTermsFilter(PlatformTerms terms, SecurityErrorHandlers errors) {
        this.terms = terms;
        this.errors = errors;
    }

    static boolean exempt(String path) {
        return !path.startsWith("/api/v1/") || path.startsWith("/api/v1/auth/") || path.startsWith("/api/v1/public/") || path.startsWith("/api/v1/platform/")
                || path.startsWith("/api/v1/simulator/") || path.equals("/api/v1/organization/platform-terms") || path.equals("/api/v1/permissions")
                || path.equals("/api/v1/client-errors") || path.equals("/api/v1/webhooks/payments");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain) throws ServletException, IOException {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof AccountPrincipal who && !exempt(request.getRequestURI().substring(request.getContextPath().length()))
                && !terms.pending(who).isEmpty()) {
            errors.write(request, response, ErrorCode.PLATFORM_TERMS_PENDING);
            return;
        }
        chain.doFilter(request, response);
    }
}
