package br.com.ctcore.payment;

import static org.mockito.Mockito.RETURNS_DEEP_STUBS;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import br.com.ctcore.integration.PaymentGateway;
import java.time.Clock;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

class PaymentReconciliationTest {
    @Test
    @DisplayName("Issue 1005: a falha na conciliação de um dono (fatura ou cadastro) não impede a do seguinte")
    void oneOwnerFailingDoesNotStopTheNext() {
        var gateway = mock(PaymentGateway.class);
        when(gateway.isEnabled()).thenReturn(true);
        PaymentOwner broken = mock(PaymentOwner.class), next = mock(PaymentOwner.class);
        doThrow(new IllegalStateException("fora do ar")).when(broken).reconcile();
        new PaymentReconciliation(null, mock(JdbcClient.class, RETURNS_DEEP_STUBS), null, gateway, Clock.systemUTC(), List.of(broken, next)).runHourly();
        verify(next).reconcile();
    }
}
