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

/** RF-PAG-01: contas de recebimento da organização e a conta de cada unidade; a organização é a do vínculo ativo. */
@RestController
@RequestMapping("/api/v1")
class PaymentAccountController {
    record NewAccount(String nickname) {}

    record UnitChoice(PaymentAccounts.Choice choice, UUID accountId) {}

    private final PaymentAccounts accounts;

    PaymentAccountController(PaymentAccounts accounts) {
        this.accounts = accounts;
    }

    @GetMapping("/payment-accounts")
    List<PaymentAccounts.Account> list(@AuthenticationPrincipal AccountPrincipal who) {
        return accounts.list(who);
    }

    @PostMapping("/payment-accounts")
    @ResponseStatus(HttpStatus.CREATED)
    PaymentAccounts.Account connect(@AuthenticationPrincipal AccountPrincipal who, @RequestBody NewAccount body, HttpServletRequest request) {
        return accounts.connect(who, body.nickname(), request.getRemoteAddr());
    }

    @PostMapping("/payment-accounts/{id}/connection")
    PaymentAccounts.Account reconnect(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, HttpServletRequest request) {
        return accounts.reconnect(who, id, request.getRemoteAddr());
    }

    @DeleteMapping("/payment-accounts/{id}/connection")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void disconnect(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id,
            @RequestHeader(value = "X-Reauth-Token", required = false) String token, HttpServletRequest request) {
        accounts.disconnect(who, id, token, request.getRemoteAddr());
    }

    @PutMapping("/payment-accounts/{id}/default")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void makeDefault(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, HttpServletRequest request) {
        accounts.makeDefault(who, id, request.getRemoteAddr());
    }

    @PutMapping("/units/{id}/payment-account")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void assign(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, @RequestBody UnitChoice body, HttpServletRequest request) {
        accounts.assign(who, id, body.choice(), body.accountId(), request.getRemoteAddr());
    }
}
