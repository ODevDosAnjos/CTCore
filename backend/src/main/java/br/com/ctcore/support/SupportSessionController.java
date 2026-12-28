package br.com.ctcore.support;

import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.SessionService;
import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
class SupportSessionController {
    record Body(UUID organizationId) {}

    private final SupportSessions support;
    private final SessionService sessions;

    SupportSessionController(SupportSessions support, SessionService sessions) {
        this.support = support;
        this.sessions = sessions;
    }

    // RF-PNL-04
    @PostMapping("/api/v1/platform/support")
    SessionService.SessionView enter(@AuthenticationPrincipal AccountPrincipal who, @RequestBody Body body, HttpServletRequest request) {
        return sessions.view(support.enter(who, body.organizationId(), request.getRemoteAddr()));
    }

    @DeleteMapping("/api/v1/platform/support")
    SessionService.SessionView leave(@AuthenticationPrincipal AccountPrincipal who, HttpServletRequest request) {
        return sessions.view(support.leave(who, request.getRemoteAddr()));
    }
}
