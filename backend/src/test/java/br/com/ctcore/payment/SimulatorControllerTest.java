package br.com.ctcore.payment;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.integration.PaymentGateway;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class SimulatorControllerTest {
    @Test
    @DisplayName("CA18: com o pagamento real ou desligado, as rotas do simulador respondem 404")
    void onlyWithTheSimulator() {
        var controller = new SimulatorController(mock(PaymentGateway.class), null, null, null, null);
        assertThatThrownBy(() -> controller.view("x")).isInstanceOf(ApiStatusException.class).hasMessage("NOT_FOUND");
        assertThatThrownBy(() -> controller.act("x", null)).isInstanceOf(ApiStatusException.class).hasMessage("NOT_FOUND");
    }
}
