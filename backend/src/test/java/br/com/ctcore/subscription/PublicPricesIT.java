package br.com.ctcore.subscription;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.organization.OrganizationBase;
import java.time.Instant;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RN-SIT-03, RF-PNL-06 (issue 1146): o preço que o site lê, sem sessão, muda na data de início do reajuste, no fuso de Brasília. */
@Import(PublicPricesIT.Config.class)
class PublicPricesIT extends OrganizationBase {
    /** Relógio que respeita o fuso pedido: o "hoje" de Brasília precisa ser diferente da data UTC. */
    @TestConfiguration
    static class Config {
        @Bean
        @Primary
        SubscriptionBase.MutableClock siteClock() {
            return new SubscriptionBase.MutableClock();
        }
    }

    @Autowired SubscriptionBase.MutableClock clock;

    /** A tabela é da plataforma: o truncate das organizações não a limpa. */
    @BeforeEach
    @AfterEach
    void onlyInitialPrice() {
        adminJdbc().update("delete from subscription_price where effective_from > date '2000-01-01'");
    }

    /** O corpo só pode ter os dois valores em vigor, com CORS liberado e sem cache. */
    private void sitePrice(String at, long base, long seat) throws Exception {
        clock.now = Instant.parse(at);
        var r = mvc.perform(MockMvcRequestBuilders.get("/api/v1/public/prices").secure(true).header("Origin", "https://site.example"))
                .andReturn().getResponse();
        assertThat(r.getStatus()).as(r.getContentAsString()).isEqualTo(200);
        assertThat(r.getContentAsString()).as(at).isEqualTo("{\"baseCents\":" + base + ",\"seatCents\":" + seat + "}");
        assertThat(r.getHeader("Access-Control-Allow-Origin")).isEqualTo("*");
        assertThat(r.getHeader("Cache-Control")).contains("no-store");
    }

    @Test
    @DisplayName("#1146: preço de lançamento; o programado não aparece antes e vale da meia-noite de Brasília em diante")
    void followsEffectiveDate() throws Exception {
        sitePrice("2026-11-15T12:00:00Z", 15000, 5000);
        adminJdbc().update("insert into subscription_price (base_cents, seat_cents, effective_from, announced_at) values (20000, 6000, date '2026-11-16', timestamptz '2026-10-17 12:00:00-03')");
        sitePrice("2026-11-16T02:59:59Z", 15000, 5000); // 23:59:59 do dia 15 em Brasília
        sitePrice("2026-11-16T03:00:00Z", 20000, 6000); // 00:00 do dia 16 em Brasília
    }
}
