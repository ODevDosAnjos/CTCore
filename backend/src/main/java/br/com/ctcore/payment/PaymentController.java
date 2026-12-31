package br.com.ctcore.payment;

import br.com.ctcore.identity.AccountPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** RN-COB-12: a organização e a unidade vêm da sessão e da cobrança; o valor nunca vem do cliente (só é conferido). */
@RestController
class PaymentController {
    private final Payments payments;

    PaymentController(Payments payments) {
        this.payments = payments;
    }

    @PostMapping("/api/v1/charges/{id}/payments")
    @ResponseStatus(HttpStatus.CREATED)
    Payments.Registered register(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody Payments.Input input, HttpServletRequest request) {
        return payments.register(who, id, input, request.getRemoteAddr());
    }

    /** RN-INA-05: antes de registrar, quem volta e o que nasce se estas cobranças forem pagas. */
    @GetMapping("/api/v1/charges/return-preview")
    Payments.ReturnPreview returnPreview(@AuthenticationPrincipal AccountPrincipal who, @RequestParam(required = false) List<UUID> ids) {
        return payments.returnPreview(who, ids);
    }

    /** RF-COB-04, RNF-63: várias cobranças com o mesmo meio e a mesma data; 201 ao registrar, 200 na repetição do mesmo requestId. */
    @PostMapping("/api/v1/charges/payments")
    ResponseEntity<Payments.BatchPaid> registerBatch(@AuthenticationPrincipal AccountPrincipal who, @RequestBody Payments.BatchInput input, HttpServletRequest request) {
        var result = payments.registerBatch(who, input, request.getRemoteAddr());
        return ResponseEntity.status(result.created() ? HttpStatus.CREATED : HttpStatus.OK).body(result.body());
    }
}
