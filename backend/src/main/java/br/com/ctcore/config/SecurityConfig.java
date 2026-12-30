package br.com.ctcore.config;

import br.com.ctcore.api.error.SecurityErrorHandlers;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.PlatformStaff;
import br.com.ctcore.support.SupportAccess;
import br.com.ctcore.support.SupportModeFilter;
import br.com.ctcore.documents.PlatformTerms;
import br.com.ctcore.documents.PlatformTermsFilter;
import br.com.ctcore.identity.SessionAuthenticationFilter;
import br.com.ctcore.identity.SessionService;
import br.com.ctcore.identity.TwoFactorGateFilter;
import br.com.ctcore.identity.TwoFactorService;
import br.com.ctcore.isolation.OrganizationScopeFilter;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.subscription.SubscriptionGuardFilter;
import org.springframework.context.annotation.Lazy;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.web.authentication.AnonymousAuthenticationFilter;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfTokenRepository;

@Configuration
@EnableMethodSecurity
public class SecurityConfig {

    /** Tudo protegido por padrão; rotas públicas são liberadas uma a uma pelos itens que as criam; as de /api/v1/auth são da #18. */
    @Bean
    SecurityFilterChain filterChain(HttpSecurity http, SecurityErrorHandlers errors,
            @Lazy OrganizationTransactions transactions, @Lazy JdbcClient jdbc, @Lazy SessionService sessions, @Lazy TwoFactorService twoFactor, @Lazy PlatformTerms platformTerms,
            @Lazy AuditService audit, @Lazy PlatformStaff staff, @Lazy SupportAccess supportAccess,
            CsrfTokenRepository csrfTokens,
            @Value("${ctcore.security.require-https:true}") boolean requireHttps) throws Exception {
        http.addFilterBefore(new SessionAuthenticationFilter(sessions), AnonymousAuthenticationFilter.class)
                .addFilterAfter(new TwoFactorGateFilter(twoFactor, errors), SessionAuthenticationFilter.class)
                .addFilterAfter(new OrganizationScopeFilter(errors, transactions, jdbc), AnonymousAuthenticationFilter.class)
                .addFilterAfter(new SupportModeFilter(transactions, jdbc, errors, audit, staff, supportAccess), OrganizationScopeFilter.class)
                .addFilterAfter(new SubscriptionGuardFilter(transactions, jdbc, errors), SupportModeFilter.class)
                .addFilterAfter(new PlatformTermsFilter(platformTerms, errors), SubscriptionGuardFilter.class)
                // Sessão no servidor (account_session), nunca no contêiner.
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(a -> a
                        .requestMatchers("/actuator/**").permitAll()
                        // RN-PAG-10: aviso do provedor, sem sessão; qualquer método chega ao controller, que só aceita POST (405 nos outros).
                        .requestMatchers("/api/v1/webhooks/payments").permitAll()
                        // Issue 1005: página de teste do provedor, sem sessão; fora do modo simulado o controller responde 404.
                        .requestMatchers("/api/v1/simulator/**").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/auth/login", "/api/v1/auth/login/two-factor", "/api/v1/auth/login/code",
                                "/api/v1/auth/login/code/request", "/api/v1/auth/password-reset",
                                "/api/v1/auth/password-reset/*", "/api/v1/auth/invitations/*/accept",
                                "/api/v1/public/signup", "/api/v1/public/signup/coupon-check", "/api/v1/public/signup/email/confirm",
                                "/api/v1/public/signup/*/email/resend", "/api/v1/public/signup/*/payment",
                                "/api/v1/public/trial/*/requests", "/api/v1/public/charges/*/payments").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/v1/auth/invitations/*", "/api/v1/public/receipts/*", "/api/v1/public/receipts/*/pdf",
                                "/api/v1/public/signup/options", "/api/v1/public/documents/*", "/api/v1/public/prices", "/api/v1/public/signup/*/email-status", "/api/v1/public/signup/*/first-invoice",
                                "/api/v1/public/trial/*", "/api/v1/public/charges/*").permitAll()
                        .anyRequest().authenticated())
                .exceptionHandling(e -> e.authenticationEntryPoint(errors).accessDeniedHandler(errors))
                // D7: toda resposta garante o cookie XSRF-TOKEN; o SPA o lê e devolve em X-XSRF-TOKEN.
                .csrf(c -> c.csrfTokenRepository(csrfTokens).ignoringRequestMatchers("/api/v1/webhooks/payments", "/api/v1/simulator/**")
                        .csrfTokenRequestHandler(new SpaCsrfTokenRequestHandler())
                        // Issue 1198: com STATELESS, o Spring trata cada requisição autenticada como um login e trocaria o token em todas; a gravação
                        // feita junto com uma leitura levaria o token antigo e receberia 403. Quem troca é o AuthController, ao entrar e ao sair.
                        .sessionAuthenticationStrategy((authentication, request, response) -> {}))
                .headers(h -> h.httpStrictTransportSecurity(s -> s.maxAgeInSeconds(31536000).includeSubDomains(true)));
        if (requireHttps) {
            http.requiresChannel(c -> c.requestMatchers(r -> !r.getRequestURI().startsWith("/actuator/")).requiresSecure());
        }
        return http.build();
    }

    /** O cookie XSRF-TOKEN, legível pelo SPA; o AuthController usa o mesmo para trocar o token ao entrar e ao sair. */
    @Bean
    CsrfTokenRepository csrfTokenRepository() {
        return CookieCsrfTokenRepository.withHttpOnlyFalse();
    }

    /** Único codificador de senha da plataforma: Argon2id. */
    @Bean
    public PasswordEncoder passwordEncoder() {
        return Argon2PasswordEncoder.defaultsForSpringSecurity_v5_8();
    }
}
