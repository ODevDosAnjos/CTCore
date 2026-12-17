package br.com.ctcore.payment;

import br.com.ctcore.identity.AccountPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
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

/** RF-PAG-02, RN-COB-21: pagamento online pelo portal e situação da cobrança do link do e-mail, depois do portão do termo. */
@RestController
class PortalPaymentController {
    /** {@code cardToken}: só nos cartões (RN-PAG-08). */
    record PaymentStart(UUID id, List<UUID> chargeIds, String method, String cardToken) {}

    private final PortalPayments payments;

    PortalPaymentController(PortalPayments payments) {
        this.payments = payments;
    }

    @GetMapping("/api/v1/portal/payments/options")
    PortalPayments.Options options(@AuthenticationPrincipal AccountPrincipal who, @RequestParam(required = false) List<UUID> ids) {
        return payments.options(who, ids);
    }

    @PostMapping("/api/v1/portal/payments")
    @ResponseStatus(HttpStatus.CREATED)
    PortalPayments.Started start(@AuthenticationPrincipal AccountPrincipal who, @RequestBody PaymentStart body, HttpServletRequest request) {
        return payments.start(who, body.id(), body.chargeIds(), body.method(), body.cardToken(), request.getRemoteAddr());
    }

    @GetMapping("/api/v1/portal/payments/{id}")
    PortalPayments.Started status(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id) {
        return payments.status(who, id);
    }

    @GetMapping("/api/v1/portal/charges/{id}")
    PortalPayments.Link link(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id) {
        return payments.link(who, id);
    }
}
