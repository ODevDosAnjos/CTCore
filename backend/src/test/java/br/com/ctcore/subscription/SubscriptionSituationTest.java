package br.com.ctcore.subscription;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.subscription.SubscriptionSituation.Facts;
import java.time.LocalDate;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class SubscriptionSituationTest {
    static final LocalDate TODAY = LocalDate.parse("2026-06-15");

    static Facts due(LocalDate due) {
        return new Facts(true, TODAY.plusDays(20), null, false, null, due);
    }

    @Test
    @DisplayName("CA11 (RN-ASS-14): vencida há 1, 8, 31 e 121 dias vira Em atraso, Somente leitura, Suspensa e Cancelada; no dia do vencimento ainda é Ativa")
    void overdueLadder() {
        assertThat(SubscriptionSituation.of(TODAY, due(TODAY))).isEqualTo(SubscriptionSituation.ACTIVE);
        assertThat(SubscriptionSituation.of(TODAY, due(TODAY.minusDays(1)))).isEqualTo(SubscriptionSituation.OVERDUE);
        assertThat(SubscriptionSituation.of(TODAY, due(TODAY.minusDays(7)))).isEqualTo(SubscriptionSituation.OVERDUE);
        assertThat(SubscriptionSituation.of(TODAY, due(TODAY.minusDays(8)))).isEqualTo(SubscriptionSituation.READ_ONLY);
        assertThat(SubscriptionSituation.of(TODAY, due(TODAY.minusDays(30)))).isEqualTo(SubscriptionSituation.READ_ONLY);
        assertThat(SubscriptionSituation.of(TODAY, due(TODAY.minusDays(31)))).isEqualTo(SubscriptionSituation.SUSPENDED);
        assertThat(SubscriptionSituation.of(TODAY, due(TODAY.minusDays(120)))).isEqualTo(SubscriptionSituation.SUSPENDED);
        assertThat(SubscriptionSituation.of(TODAY, due(TODAY.minusDays(121)))).isEqualTo(SubscriptionSituation.CANCELED);
        assertThat(SubscriptionSituation.of(TODAY, due(TODAY.minusDays(151)))).isEqualTo(SubscriptionSituation.CLOSED);
    }

    @Test
    @DisplayName("CA11: cancelamento pedido vale até o fim do ciclo; depois vira Cancelada e, 30 dias depois, Encerrada")
    void cancelRequested() {
        Facts f = new Facts(true, TODAY, null, true, null, null);
        assertThat(SubscriptionSituation.of(TODAY.minusDays(1), f)).isEqualTo(SubscriptionSituation.CANCEL_SCHEDULED);
        assertThat(SubscriptionSituation.of(TODAY, f)).isEqualTo(SubscriptionSituation.CANCELED);
        assertThat(SubscriptionSituation.of(TODAY.plusDays(29), f)).isEqualTo(SubscriptionSituation.CANCELED);
        assertThat(SubscriptionSituation.of(TODAY.plusDays(30), f)).isEqualTo(SubscriptionSituation.CLOSED);
    }

    @Test
    @DisplayName("RN-ASS-11: cancelamento imediato (reembolso) vale na data; cortesia e aguardando pagamento são as situações de base")
    void baseSituations() {
        assertThat(SubscriptionSituation.of(TODAY, new Facts(true, TODAY.plusDays(5), null, false, TODAY, null))).isEqualTo(SubscriptionSituation.CANCELED);
        assertThat(SubscriptionSituation.of(TODAY, new Facts(true, TODAY.plusDays(5), TODAY.plusDays(5), false, null, null))).isEqualTo(SubscriptionSituation.COURTESY);
        assertThat(SubscriptionSituation.of(TODAY, new Facts(true, TODAY.plusDays(5), TODAY, false, null, null))).isEqualTo(SubscriptionSituation.ACTIVE);
        assertThat(SubscriptionSituation.of(TODAY, new Facts(false, TODAY.plusDays(5), null, false, null, TODAY.plusDays(5)))).isEqualTo(SubscriptionSituation.AWAITING_PAYMENT);
    }

    @Test
    @DisplayName("Quem bloqueia o quê: Somente leitura só escrita; Suspensa, Cancelada e Encerrada tudo")
    void blocks() {
        assertThat(SubscriptionSituation.READ_ONLY.blocksWrites()).isTrue();
        assertThat(SubscriptionSituation.READ_ONLY.blocksAll()).isFalse();
        assertThat(SubscriptionSituation.OVERDUE.blocksWrites()).isFalse();
        for (var s : new SubscriptionSituation[] {SubscriptionSituation.SUSPENDED, SubscriptionSituation.CANCELED, SubscriptionSituation.CLOSED}) {
            assertThat(s.blocksAll()).isTrue();
            assertThat(s.blocksWrites()).isTrue();
        }
    }

    @Test
    @DisplayName("RF-PNL-04 (D3): a marca de suspensão da plataforma vale até reativar, mesmo em dia; cancelada vale mais")
    void platformSuspension() {
        assertThat(SubscriptionSituation.of(TODAY, new Facts(true, TODAY.plusDays(20), null, false, null, null, true))).isEqualTo(SubscriptionSituation.SUSPENDED);
        assertThat(SubscriptionSituation.of(TODAY, new Facts(true, TODAY.plusDays(20), TODAY.plusDays(20), false, null, TODAY, true))).isEqualTo(SubscriptionSituation.SUSPENDED);
        assertThat(SubscriptionSituation.of(TODAY, new Facts(true, TODAY.plusDays(20), null, false, TODAY, null, true))).isEqualTo(SubscriptionSituation.CANCELED);
    }
}
