package br.com.ctcore.payment;

import br.com.ctcore.identity.AccountPrincipal;
import jakarta.servlet.http.HttpServletRequest;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** RF-PAG-01: conectar, reconectar e desconectar a conta de pagamentos da unidade; a organização é a do vínculo ativo. */
@RestController
@RequestMapping("/api/v1/units/{id}/payment-connection")
class PaymentConnectionController {
    private final PaymentConnections connections;

    PaymentConnectionController(PaymentConnections connections) {
        this.connections = connections;
    }

    @PostMapping
    PaymentConnections.Connection connect(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id, HttpServletRequest request) {
        return connections.connect(who, id, request.getRemoteAddr());
    }

    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void disconnect(@AuthenticationPrincipal AccountPrincipal who, @PathVariable UUID id,
            @RequestHeader(value = "X-Reauth-Token", required = false) String token, HttpServletRequest request) {
        connections.disconnect(who, id, token, request.getRemoteAddr());
    }
}
