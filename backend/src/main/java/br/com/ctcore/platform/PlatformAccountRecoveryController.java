package br.com.ctcore.platform;

import br.com.ctcore.identity.AccountPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** RF-PNL-14: recuperar o acesso de uma conta (só o Dono). O e-mail vai no corpo, para não ficar no endereço nem no log. */
@RestController
@RequestMapping("/api/v1/platform/accounts")
class PlatformAccountRecoveryController {
    record Lookup(String email) {}

    private final PlatformAccountRecovery recovery;

    PlatformAccountRecoveryController(PlatformAccountRecovery recovery) {
        this.recovery = recovery;
    }

    @PostMapping("/lookup")
    PlatformAccountRecovery.Account lookup(@AuthenticationPrincipal AccountPrincipal who, @RequestBody Lookup body, HttpServletRequest request) {
        return recovery.lookup(who, body.email(), request.getRemoteAddr());
    }

    @PostMapping("/{id}/two-factor/reset")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void resetTwoFactor(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody PlatformAccountRecovery.Reset body,
            @RequestHeader(value = "X-Reauth-Token", required = false) String token, HttpServletRequest request) {
        recovery.resetTwoFactor(who, id, body, token, request.getRemoteAddr());
    }
}
