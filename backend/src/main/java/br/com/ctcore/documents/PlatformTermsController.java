package br.com.ctcore.documents;

import br.com.ctcore.identity.AccountPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** RF-PNL-07 (D5): o aceite do Coordenador. */
@RestController
@RequestMapping("/api/v1/organization/platform-terms")
class PlatformTermsController {
    private final PlatformTerms terms;

    PlatformTermsController(PlatformTerms terms) {
        this.terms = terms;
    }

    @GetMapping
    PlatformTerms.View view(@AuthenticationPrincipal AccountPrincipal who) {
        return terms.view(who);
    }

    @PostMapping
    PlatformTerms.View accept(@AuthenticationPrincipal AccountPrincipal who, @RequestBody(required = false) PlatformTerms.Input input, HttpServletRequest request) {
        return terms.accept(who, input, request.getRemoteAddr());
    }
}
