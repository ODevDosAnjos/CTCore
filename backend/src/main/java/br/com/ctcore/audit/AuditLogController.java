package br.com.ctcore.audit;

import br.com.ctcore.api.page.PageResponse;
import br.com.ctcore.identity.AccountPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** RF-AUD-01 a 03: Configurações › Auditoria. */
@RestController
class AuditLogController {
    private final AuditLog log;

    AuditLogController(AuditLog log) {
        this.log = log;
    }

    @GetMapping("/api/v1/audit")
    PageResponse<AuditLog.Item> list(@AuthenticationPrincipal AccountPrincipal who, @RequestParam(required = false) String from,
            @RequestParam(required = false) String to, @RequestParam(required = false) UUID actorId, @RequestParam(required = false) UUID unitId,
            @RequestParam(required = false) String area, @RequestParam(required = false) Integer page, @RequestParam(required = false) Integer size) {
        return log.list(who, new AuditLog.Filter(from, to, actorId, unitId, area, page, size));
    }

    @GetMapping("/api/v1/audit/{id}")
    AuditLog.Detail detail(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id) {
        return log.detail(who, id);
    }

    @GetMapping("/api/v1/audit/export")
    AuditLog.Export export(@AuthenticationPrincipal AccountPrincipal who, @RequestParam(required = false) String from,
            @RequestParam(required = false) String to, @RequestParam(required = false) UUID actorId, @RequestParam(required = false) UUID unitId,
            @RequestParam(required = false) String area, HttpServletRequest request) {
        return log.export(who, new AuditLog.Filter(from, to, actorId, unitId, area, null, null), request.getRemoteAddr());
    }

    @GetMapping("/api/v1/audit/filters")
    AuditLog.Options filters(@AuthenticationPrincipal AccountPrincipal who) {
        return log.filters(who);
    }
}
