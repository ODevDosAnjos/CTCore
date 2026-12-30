package br.com.ctcore.payment;

import br.com.ctcore.identity.AccountPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** RF-PAG-01: a conta de recebimento da academia e a chave de pagamento online; a organização é a do vínculo ativo. */
@RestController
@RequestMapping("/api/v1/payment-accounts")
class PaymentAccountController {
    record OnlinePayment(Boolean enabled) {}

    private final PaymentAccounts accounts;

    PaymentAccountController(PaymentAccounts accounts) {
        this.accounts = accounts;
    }

    @GetMapping
    List<PaymentAccounts.Account> list(@AuthenticationPrincipal AccountPrincipal who) {
        return accounts.list(who);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    PaymentAccounts.Account connect(@AuthenticationPrincipal AccountPrincipal who, HttpServletRequest request) {
        return accounts.connect(who, request.getRemoteAddr());
    }

    @PostMapping("/{id}/connection")
    PaymentAccounts.Account reconnect(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, HttpServletRequest request) {
        return accounts.reconnect(who, id, request.getRemoteAddr());
    }

    @DeleteMapping("/{id}/connection")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void disconnect(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id,
            @RequestHeader(value = "X-Reauth-Token", required = false) String token, HttpServletRequest request) {
        accounts.disconnect(who, id, token, request.getRemoteAddr());
    }

    @GetMapping("/online-payment")
    OnlinePayment onlinePayment(@AuthenticationPrincipal AccountPrincipal who) {
        return new OnlinePayment(accounts.onlinePayment(who));
    }

    @PutMapping("/online-payment")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void setOnlinePayment(@AuthenticationPrincipal AccountPrincipal who, @RequestBody OnlinePayment body, HttpServletRequest request) {
        accounts.setOnlinePayment(who, body.enabled(), request.getRemoteAddr());
    }
}
