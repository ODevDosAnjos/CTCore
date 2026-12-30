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

    private static final String ID = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
    private static final String[] PAYMENT_WRITES = {"/api/v1/charges/" + ID + "/payments", "/api/v1/charges/payments", "/api/v1/payment-proofs/" + ID + "/confirm",
            "/api/v1/payment-proofs/" + ID + "/refuse"};

    @Test
    @DisplayName("RN-ASS-28, RF-ASS-05: em Somente leitura a gestão registra pagamento e confirma ou recusa comprovante")
    void readOnlyPaymentWrites() {
        var s = SubscriptionSituation.READ_ONLY;
        for (String path : PAYMENT_WRITES) {
            assertThat(SubscriptionGuardFilter.decide(s, "POST", true, path)).as(path).isNull();
            assertThat(SubscriptionGuardFilter.decide(s, "POST", true, path.replace(ID, ID.toUpperCase(java.util.Locale.ROOT)))).as(path).isNull();
        }
    }

    @Test
    @DisplayName("RN-ASS-28: Suspensa, Cancelada e Encerrada continuam recusando o pagamento e a conferência")
    void paymentWritesStayBlocked() {
        for (var s : new SubscriptionSituation[] {SubscriptionSituation.SUSPENDED, SubscriptionSituation.CANCELED, SubscriptionSituation.CLOSED}) {
            for (String path : PAYMENT_WRITES) {
                assertThat(SubscriptionGuardFilter.decide(s, "POST", true, path)).as(s + " " + path).isEqualTo(ErrorCode.SUBSCRIPTION_SUSPENDED);
                assertThat(SubscriptionGuardFilter.decide(s, "POST", false, path)).as(s + " " + path).isEqualTo(ErrorCode.SUBSCRIPTION_SUSPENDED);
            }
        }
    }

    @Test
    @DisplayName("RN-ASS-28: só o método e o caminho exatos passam; o que é parecido continua recusado em Somente leitura")
    void readOnlyNearMisses() {
        var s = SubscriptionSituation.READ_ONLY;
        for (String path : PAYMENT_WRITES) {
            for (String method : new String[] {"PUT", "PATCH", "DELETE"}) {
                assertThat(SubscriptionGuardFilter.decide(s, method, true, path)).as(method + " " + path).isEqualTo(ErrorCode.SUBSCRIPTION_READ_ONLY);
            }
            for (String other : new String[] {path + "/", path + "/x", path + "s", path + ";x", path.replace(ID, "1"), path.replace(ID, ID + "/x"), path.replace(ID, ".."), "/x" + path}) {
                if (other.equals(path)) continue; // a rota em grupo não tem id para trocar
                assertThat(SubscriptionGuardFilter.decide(s, "POST", true, other)).as(other).isEqualTo(ErrorCode.SUBSCRIPTION_READ_ONLY);
            }
        }
        for (String path : new String[] {"/api/v1/charges/" + ID + "/%70ayments", "/api/v1/charges/" + ID + "/cancel", "/api/v1/charges/cancel",
                "/api/v1/charges/" + ID + "/refund", "/api/v1/charges/renegotiate", "/api/v1/charges/one-off", "/api/v1/charges//payments", "/api/v1/charges/reminders", "/api/v1/students/" + ID + "/charges",
                "/api/v1/students/" + ID + "/modalities/" + ID + "/next-charge/cancel", "/api/v1/billing/payment-cases/" + ID + "/resolve",
                "/api/v1/payables/" + ID + "/pay", "/api/v1/charges/" + ID + "/confirm", "/api/v1/payment-proofs/" + ID + "/payments"}) {
            assertThat(SubscriptionGuardFilter.decide(s, "POST", true, path)).as(path).isEqualTo(ErrorCode.SUBSCRIPTION_READ_ONLY);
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
