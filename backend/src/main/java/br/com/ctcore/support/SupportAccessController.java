package br.com.ctcore.support;

import br.com.ctcore.identity.AccountPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
class SupportAccessController {
    private final SupportAccess access;

    SupportAccessController(SupportAccess access) {
        this.access = access;
    }

    // RN-PNL-03
    @GetMapping("/api/v1/support-access")
    SupportAccess.Listing list(@AuthenticationPrincipal AccountPrincipal who) {
        return access.list(who);
    }

    @PostMapping("/api/v1/support-access")
    @ResponseStatus(HttpStatus.CREATED)
    SupportAccess.Grant grant(@AuthenticationPrincipal AccountPrincipal who, HttpServletRequest request) {
        return access.grant(who, request.getRemoteAddr());
    }

    @PostMapping("/api/v1/support-access/{id}/end")
    SupportAccess.Grant end(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, HttpServletRequest request) {
        return access.end(who, id, request.getRemoteAddr());
    }
}
