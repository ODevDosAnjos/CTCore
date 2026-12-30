package br.com.ctcore.payment;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * RN-COB-21 (issue 1290): the page of the payment link of the e-mails, without session. The POST takes no body, so nothing the browser says is accepted;
 * it keeps the CSRF protection. Nothing is cached.
 */
@RestController
@RequestMapping("/api/v1/public/charges")
class PublicChargeController {
    private final PublicCharges charges;

    PublicChargeController(PublicCharges charges) {
        this.charges = charges;
    }

    @GetMapping("/{code}")
    ResponseEntity<PublicCharges.View> get(@PathVariable String code, HttpServletRequest request) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(charges.view(code, request.getRemoteAddr()));
    }

    @PostMapping("/{code}/payments")
    ResponseEntity<PublicCharges.Started> pay(@PathVariable String code, HttpServletRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).cacheControl(CacheControl.noStore()).body(charges.pay(code, request.getRemoteAddr()));
    }
}
