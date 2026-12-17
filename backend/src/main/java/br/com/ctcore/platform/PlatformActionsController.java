package br.com.ctcore.platform;

import br.com.ctcore.identity.AccountPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import java.time.LocalDate;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** RF-PNL-04: as rotas das ações do painel sobre uma organização. */
@RestController
@RequestMapping("/api/v1/platform/organizations/{id}")
class PlatformActionsController {
    record CourtesyBody(Integer days) {}
    record ReasonBody(String reason) {}
    record TransferBody(UUID accountId, String proof) {}
    record FeatureBody(Boolean enabled) {}

    private final PlatformActions actions;

    PlatformActionsController(PlatformActions actions) {
        this.actions = actions;
    }

    @PostMapping("/courtesy")
    Map<String, LocalDate> courtesy(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody CourtesyBody body) {
        return Map.of("until", actions.courtesy(who, id, body.days()));
    }

    @PostMapping("/discount")
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, UUID> grantDiscount(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody PlatformActions.DiscountBody body) {
        return Map.of("id", actions.grantDiscount(who, id, body));
    }

    @PutMapping("/discount")
    Map<String, UUID> replaceDiscount(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody PlatformActions.DiscountBody body) {
        return Map.of("id", actions.replaceDiscount(who, id, body));
    }

    @DeleteMapping("/discount")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void endDiscount(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestParam UUID discountId) {
        actions.endDiscount(who, id, discountId);
    }

    @PostMapping("/suspension")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void suspend(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody ReasonBody body) {
        actions.suspend(who, id, body.reason());
    }

    @DeleteMapping("/suspension")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void reactivate(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id) {
        actions.reactivate(who, id);
    }

    @PostMapping("/cancellation")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void cancel(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody ReasonBody body) {
        actions.cancel(who, id, body.reason());
    }

    @PostMapping("/refund")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void refund(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id) {
        actions.refund(who, id);
    }

    @PostMapping("/coordinator-invite/resend")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void resendInvite(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id) {
        actions.resendCoordinatorInvite(who, id);
    }

    @PostMapping("/coordination-transfer")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void transfer(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody TransferBody body, HttpServletRequest request) {
        actions.transferCoordination(who, id, body.accountId(), body.proof(), request.getRemoteAddr());
    }

    @PutMapping("/features/{key}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void feature(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @PathVariable String key, @RequestBody FeatureBody body) {
        actions.setFeature(who, id, key, body.enabled());
    }
}
