package br.com.ctcore.subscription;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.api.error.ErrorCode;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class SubscriptionGuardFilterTest {
    @Test
    @DisplayName("CA14: Somente leitura barra escrita da gestão; leitura, portal e pagamento do aluno seguem")
    void readOnly() {
        var s = SubscriptionSituation.READ_ONLY;
        assertThat(SubscriptionGuardFilter.decide(s, "POST", true, "/api/v1/students")).isEqualTo(ErrorCode.SUBSCRIPTION_READ_ONLY);
        assertThat(SubscriptionGuardFilter.decide(s, "DELETE", true, "/api/v1/students/1")).isEqualTo(ErrorCode.SUBSCRIPTION_READ_ONLY);
        assertThat(SubscriptionGuardFilter.decide(s, "GET", true, "/api/v1/students")).isNull();
        assertThat(SubscriptionGuardFilter.decide(s, "POST", false, "/api/v1/portal/charges/1/payments")).isNull();
    }

    @Test
    @DisplayName("RF-ASS-05 (CA7): Somente leitura barra PUT e PATCH da gestão; assinatura, /auth e aviso do provedor seguem, e outra situação não é afetada")
    void readOnlyEveryWriteAndFreeRoutes() {
        var s = SubscriptionSituation.READ_ONLY;
        for (var method : new String[] {"POST", "PUT", "PATCH", "DELETE"}) {
            assertThat(SubscriptionGuardFilter.decide(s, method, true, "/api/v1/units/1")).as(method).isEqualTo(ErrorCode.SUBSCRIPTION_READ_ONLY);
            assertThat(SubscriptionGuardFilter.decide(s, method, true, "/api/v1/subscription/billing")).as(method).isNull();
            assertThat(SubscriptionGuardFilter.decide(s, method, true, "/api/v1/auth/reauth")).as(method).isNull();
            assertThat(SubscriptionGuardFilter.decide(s, method, false, "/api/v1/portal/me")).as(method).isNull();
            assertThat(SubscriptionGuardFilter.decide(SubscriptionSituation.ACTIVE, method, true, "/api/v1/units/1")).as(method).isNull();
        }
        assertThat(SubscriptionGuardFilter.decide(s, "POST", false, "/api/v1/webhooks/payments")).isNull();
    }

    @Test
    @DisplayName("CA14: Suspensa, Cancelada e Encerrada barram tudo, inclusive leitura e portal, menos assinatura, sessão e aviso do provedor")
    void suspended() {
        for (var s : new SubscriptionSituation[] {SubscriptionSituation.SUSPENDED, SubscriptionSituation.CANCELED, SubscriptionSituation.CLOSED}) {
            assertThat(SubscriptionGuardFilter.decide(s, "GET", true, "/api/v1/students")).isEqualTo(ErrorCode.SUBSCRIPTION_SUSPENDED);
            assertThat(SubscriptionGuardFilter.decide(s, "POST", false, "/api/v1/portal/charges/1/payments")).isEqualTo(ErrorCode.SUBSCRIPTION_SUSPENDED);
            assertThat(SubscriptionGuardFilter.decide(s, "POST", true, "/api/v1/subscription/invoices/1/payments")).isNull();
            assertThat(SubscriptionGuardFilter.decide(s, "GET", true, "/api/v1/subscription")).isNull();
            assertThat(SubscriptionGuardFilter.decide(s, "POST", true, "/api/v1/auth/logout")).isNull();
            assertThat(SubscriptionGuardFilter.decide(s, "GET", true, "/api/v1/public/receipts/X")).isNull(); // #1196 (D6)
            assertThat(SubscriptionGuardFilter.decide(s, "GET", true, "/api/v1/publicx/receipts")).isEqualTo(ErrorCode.SUBSCRIPTION_SUSPENDED);
            assertThat(SubscriptionGuardFilter.decide(s, "POST", false, "/api/v1/webhooks/payments")).isNull();
        }
    }

    @Test
    @DisplayName("CA22 (D3): sem assinatura, ou com situação que não bloqueia, nada é recusado")
    void noRestriction() {
        assertThat(SubscriptionGuardFilter.decide(null, "POST", true, "/api/v1/students")).isNull();
        for (var s : new SubscriptionSituation[] {SubscriptionSituation.ACTIVE, SubscriptionSituation.OVERDUE, SubscriptionSituation.COURTESY, SubscriptionSituation.CANCEL_SCHEDULED}) {
            assertThat(SubscriptionGuardFilter.decide(s, "POST", true, "/api/v1/students")).isNull();
        }
    }
}
