package br.com.ctcore.subscription;

import br.com.ctcore.identity.AccountPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** RF-ASS-01 a 03 e RN-ASS-10: a assinatura da própria organização. Painel da plataforma (cortesia, desconto, reembolso, preço) fica na Sprint 15. */
@RestController
@RequestMapping("/api/v1/subscription")
class SubscriptionController {
    record PayRequest(String method, String cardToken, boolean renewAutomatically) {}

    record CancelRequest(String confirmation) {}

    private final Subscriptions subscriptions;
    private final InvoicePayments payments;
    private final Cancellation cancellation;

    SubscriptionController(Subscriptions subscriptions, InvoicePayments payments, Cancellation cancellation) {
        this.subscriptions = subscriptions;
        this.payments = payments;
        this.cancellation = cancellation;
    }

    @GetMapping
    Subscriptions.View view(@AuthenticationPrincipal AccountPrincipal who) {
        return subscriptions.view(who);
    }

    @GetMapping("/invoices")
    List<Subscriptions.InvoiceView> invoices(@AuthenticationPrincipal AccountPrincipal who) {
        return subscriptions.invoices(who);
    }

    @PostMapping("/invoices/{id}/payments")
    InvoicePayments.Result pay(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody PayRequest body,
            @RequestHeader(value = "Idempotency-Key", required = false) String key, HttpServletRequest request) {
        return payments.pay(who, id, body.method(), body.cardToken(), body.renewAutomatically(), key, request.getRemoteAddr());
    }

    @PostMapping("/cancel")
    Cancellation.Result cancel(@AuthenticationPrincipal AccountPrincipal who, @RequestBody CancelRequest body,
            @RequestHeader(value = "X-Reauth-Token", required = false) String token, HttpServletRequest request) {
        return cancellation.cancel(who, body.confirmation(), token, request.getRemoteAddr());
    }
}
