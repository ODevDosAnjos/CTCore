package br.com.ctcore.student;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

/** Relógio fixo dos ITs do portal (issue 697): a aplicação e os dados de teste leem o mesmo instante; -Dportal.now troca o padrão. */
@TestConfiguration
class PortalClock {
    /** Meio-dia de 16/12/2026 em São Paulo, já 17/12 em Kiritimati. */
    static final Instant NOW = Instant.parse(System.getProperty("portal.now", "2026-12-16T15:00:00Z"));

    /** O instante fixo, no tipo que o JDBC aceita como timestamptz. */
    static OffsetDateTime stamp() {
        return NOW.atOffset(ZoneOffset.UTC);
    }

    static LocalDate today(String zone) {
        return LocalDate.ofInstant(NOW, ZoneId.of(zone));
    }

    @Bean
    @Primary
    Clock portalClock() {
        return Clock.fixed(NOW, ZoneOffset.UTC);
    }
}
