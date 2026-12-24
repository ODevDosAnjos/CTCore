package br.com.ctcore.payment;

import br.com.ctcore.identity.AccountPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
class PaymentCasesController {
    record Resolve(String resolution) {}

    private final PaymentCases cases;

    PaymentCasesController(PaymentCases cases) {
        this.cases = cases;
    }

    @GetMapping("/api/v1/billing/payment-cases")
    PaymentCases.Listing open(@AuthenticationPrincipal AccountPrincipal who, @RequestParam(required = false) UUID unitId) {
        return cases.open(who, unitId);
    }

    @PostMapping("/api/v1/billing/payment-cases/{id}/resolve")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void resolve(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody Resolve body, HttpServletRequest request) {
        cases.resolve(who, id, body.resolution(), request.getRemoteAddr());
    }
}
