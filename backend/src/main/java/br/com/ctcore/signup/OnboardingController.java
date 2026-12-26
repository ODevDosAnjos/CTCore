package br.com.ctcore.signup;

import br.com.ctcore.identity.AccountPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** RF-CAD-04: no id in the URL; the organization is the one of the active link of the session. */
@RestController
@RequestMapping("/api/v1/organization/onboarding")
class OnboardingController {
    record UpdateRequest(Integer step, Onboarding.Action action) {}

    private final Onboarding onboarding;

    OnboardingController(Onboarding onboarding) {
        this.onboarding = onboarding;
    }

    @GetMapping
    Onboarding.View read(@AuthenticationPrincipal AccountPrincipal who) {
        return onboarding.read(who);
    }

    @PutMapping
    Onboarding.View update(@AuthenticationPrincipal AccountPrincipal who, @RequestBody UpdateRequest body, HttpServletRequest request) {
        return onboarding.update(who, body.step(), body.action(), request.getRemoteAddr());
    }
}
