package br.com.ctcore.identity;

import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.audit.AuditActor;
import jakarta.servlet.http.HttpServletRequest;
import java.time.LocalDate;
import org.springframework.context.annotation.Lazy;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** RF-AJU-04: "seen up to" mark of the release notes, only for the account of the session (no route takes an id). */
@RestController
@RequestMapping("/api/v1/auth/news-seen")
class AccountNewsController {
    record NewsSeenRequest(LocalDate until) {}

    private final JdbcClient jdbc;
    private final AccountTransactions accountTx;
    private final AccountAudit audit;

    AccountNewsController(@Lazy JdbcClient jdbc, @Lazy AccountTransactions accountTx, AccountAudit audit) {
        this.jdbc = jdbc;
        this.accountTx = accountTx;
        this.audit = audit;
    }

    @PutMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void markSeen(@AuthenticationPrincipal AccountPrincipal who, @RequestBody NewsSeenRequest body, HttpServletRequest request) {
        if (body == null || body.until() == null) throw new ApiValidationException("until", "obrigatório");
        // The mark only moves forward: an older date changes nothing and is not audited.
        boolean advanced = accountTx.forAccount(who.accountId(), () -> jdbc.sql(
                "update account set news_seen_until = :u where id = :a and (news_seen_until is null or news_seen_until < :u)")
                .param("u", body.until()).param("a", who.accountId()).update()) == 1;
        if (advanced) {
            audit.record(who.accountId(), new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role() == null ? null : who.role().name()),
                    request.getRemoteAddr(), "account.news_seen");
        }
    }
}
