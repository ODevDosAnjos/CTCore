package br.com.ctcore.payment;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.integration.PaymentCharge;
import br.com.ctcore.integration.PaymentGateway;
import br.com.ctcore.integration.PaymentMethod;
import br.com.ctcore.integration.PaymentStatus;
import br.com.ctcore.integration.simulated.SimulatedPaymentGateway;
import java.time.LocalDate;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.Set;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Issue 1005 (D3): a página de teste que faz o papel da página do provedor. Sem sessão; quem tem o id do link (UUID aleatório) age como quem está na página.
 * Fora do modo simulado toda rota responde 404. Cada ação muda o pagamento no simulador e entrega o aviso pelo mesmo caminho do webhook.
 */
@RestController
@RequestMapping("/api/v1/simulator/checkouts")
class SimulatorController {
    enum Kind { APPROVE, REFUSE, BOLETO, REFUND, DISPUTE, RESOLVE_PAYER, RESOLVE_RECEIVER }

    /** {@code method}: nas ações que criam um pagamento; {@code paymentId}: nas que mudam um que já existe; {@code amountCents}: estorno parcial (nulo, o que resta). */
    record Action(Kind action, PaymentMethod method, String paymentId, Long amountCents) {}

    record Payment(String id, PaymentMethod method, PaymentStatus status, long amountCents, long refundedCents, LocalDate boletoDueOn) {}

    /** {@code returnUrl}: a tela de onde veio; a página acrescenta ao fim o resultado (sucesso, falha, pendente ou abandono), que nunca muda estado. */
    record View(long amountCents, Set<PaymentMethod> methods, boolean open, String returnUrl, List<Payment> payments) {}

    private final PaymentGateway gateway;
    private final PaymentNotices notices;
    private final JdbcClient jdbc;

    SimulatorController(PaymentGateway gateway, PaymentNotices notices, @Lazy JdbcClient jdbc) {
        this.gateway = gateway;
        this.notices = notices;
        this.jdbc = jdbc;
    }

    @GetMapping("/{id}")
    View view(@PathVariable String id) {
        SimulatedPaymentGateway sim = simulator();
        var link = link(sim, id);
        return new View(link.amountCents(), link.methods(), link.open(), returnUrl(UUID.fromString(link.reference())), sim.paymentsOf(link.reference()).stream()
                .map(p -> new Payment(p.id(), p.method(), p.status(), p.amountCents(), p.refundedCents(), p.boletoDueOn())).toList());
    }

    @PostMapping("/{id}/actions")
    View act(@PathVariable String id, @RequestBody Action body) {
        SimulatedPaymentGateway sim = simulator();
        var link = link(sim, id);
        if (body.action() == null) throw new ApiValidationException("action", "obrigatório");
        PaymentCharge done;
        try {
            done = switch (body.action()) {
                case APPROVE -> body.paymentId() != null ? sim.approve(payment(sim, link.reference(), body).id()) : sim.pay(id, method(body), PaymentStatus.APPROVED);
                case REFUSE -> sim.pay(id, method(body), PaymentStatus.REFUSED);
                case BOLETO -> sim.pay(id, PaymentMethod.BOLETO, PaymentStatus.PENDING);
                case REFUND -> {
                    PaymentCharge p = payment(sim, link.reference(), body);
                    long amount = body.amountCents() != null ? body.amountCents() : p.amountCents() - p.refundedCents();
                    yield sim.refund(p.id(), amount, UUID.randomUUID().toString());
                }
                case DISPUTE -> sim.dispute(payment(sim, link.reference(), body).id());
                case RESOLVE_PAYER -> sim.resolveDispute(payment(sim, link.reference(), body).id(), true);
                case RESOLVE_RECEIVER -> sim.resolveDispute(payment(sim, link.reference(), body).id(), false);
            };
        } catch (IllegalStateException e) {
            throw new ApiStatusException(ErrorCode.CONFLICT);
        } catch (IllegalArgumentException e) {
            throw new ApiValidationException("amountCents", "valor inválido");
        }
        notices.receive(done.id(), link.accountId());
        return view(id);
    }

    private SimulatedPaymentGateway simulator() {
        if (gateway instanceof SimulatedPaymentGateway sim) return sim;
        throw new ApiStatusException(ErrorCode.NOT_FOUND);
    }

    private static SimulatedPaymentGateway.CheckoutState link(SimulatedPaymentGateway sim, String id) {
        try {
            return sim.checkout(id);
        } catch (NoSuchElementException e) {
            throw new ApiStatusException(ErrorCode.NOT_FOUND);
        }
    }

    private static PaymentCharge payment(SimulatedPaymentGateway sim, String reference, Action body) {
        return sim.paymentsOf(reference).stream().filter(p -> p.id().equals(body.paymentId())).findFirst()
                .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
    }

    private static PaymentMethod method(Action body) {
        if (body.method() == null) throw new ApiValidationException("method", "obrigatório");
        return body.method();
    }

    private String returnUrl(UUID reference) {
        String kind = jdbc.sql("select kind from payment_reference_owner(:r)").param("r", reference).query(String.class).optional().orElse("CHARGE");
        return switch (kind) {
            case "INVOICE" -> "/configuracoes/assinatura?aba=faturas&pagamento=" + reference + "&resultado=";
            case "SIGNUP" -> "/cadastro/aceite/" + jdbc.sql("select signup_id from signup_charge where id = :r").param("r", reference).query(UUID.class).single() + "?retorno=";
            default -> "/portal/financeiro?pagamento=" + reference + "&resultado=";
        };
    }
}
