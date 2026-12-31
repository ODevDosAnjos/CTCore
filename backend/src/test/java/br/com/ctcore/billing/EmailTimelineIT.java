package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.integration.Outbox;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/**
 * Issue 1289: o que a pessoa recebe, dia a dia, com duas mensalidades (dia 12 de maio e de junho de 2027), lembretes às 9h e prazo de bloqueio de 30 dias, numa
 * academia que bloqueia e numa que não bloqueia. As duas tarefas rodam todo dia.
 */
class EmailTimelineIT extends ReminderBase {
    private static final String BEFORE = "Lembrete: sua cobrança vence em breve";
    private static final String DUE = "Lembrete: sua cobrança vence hoje";
    private static final String LATE = "Lembrete: sua cobrança venceu e segue em aberto";

    @Autowired Outbox outbox;

    @BeforeEach
    void clear() {
        outbox.clear();
    }

    private UUID monthly(Tenant t, UUID student, String created, String due) {
        UUID id = charge(t, student, due, "OPEN");
        BillingFixtures.monthly(adminJdbc(), id);
        adminJdbc().update("update charge set notified_at = null, created_at = ?::timestamptz where id = ?", created + "T03:30:00Z", id);
        return id;
    }

    /** Os assuntos de cada dia, só dos dias com e-mail, por endereço. */
    private Map<String, Map<String, List<String>>> run(String from, String to, java.util.function.Consumer<LocalDate> before, String... addresses) {
        Map<String, Map<String, List<String>>> days = new LinkedHashMap<>();
        for (String address : addresses) days.put(address, new LinkedHashMap<>());
        for (LocalDate day = LocalDate.parse(from); !day.isAfter(LocalDate.parse(to)); day = day.plusDays(1)) {
            before.accept(day);
            Clock clock = Clock.fixed(Instant.parse(day + "T12:00:00Z"), ZoneOffset.UTC);
            outbox.clear();
            new ChargeNoticeJob(transactions, jdbc, organizations, sender(email, clock), clock).runOnce();
            job(clock.instant().toString()).runOnce();
            flush();
            for (String address : addresses) {
                var subjects = outbox.list().stream().filter(m -> m.recipient().equals(address)).map(Outbox.Message::subject).toList();
                if (!subjects.isEmpty()) days.get(address).put("%02d/%02d".formatted(day.getDayOfMonth(), day.getMonthValue()), subjects);
            }
        }
        return days;
    }

    @Test
    @DisplayName("CA: sem pagar: os dias e os assuntos nas duas academias, com o aviso de bloqueio no lugar do segundo lembrete")
    void unpaid() {
        var free = tenant();
        var blocking = tenant();
        br.com.ctcore.db.AccountFixtures.connect(blocking.unitId(), "conta-sintetica");
        br.com.ctcore.db.OverdueBlockFixtures.on(blocking.orgId());
        adminJdbc().update("update organization_settings set deactivation_days = 30 where organization_id = ?", blocking.orgId());
        for (var t : new Object[][] {{free, "linha-livre@example.com"}, {blocking, "linha-bloqueia@example.com"}}) {
            UUID s = adult((Tenant) t[0], (String) t[1]);
            monthly((Tenant) t[0], s, "2027-05-02", "2027-05-12");
            monthly((Tenant) t[0], s, "2027-06-02", "2027-06-12");
        }

        var days = run("2027-05-02", "2027-06-10", day -> {}, "linha-livre@example.com", "linha-bloqueia@example.com");

        assertThat(days.get("linha-livre@example.com")).containsExactly(Map.entry("09/05", List.of(BEFORE)), Map.entry("12/05", List.of(DUE)),
                Map.entry("15/05", List.of(LATE)), Map.entry("22/05", List.of(LATE)), Map.entry("09/06", List.of(BEFORE)));
        assertThat(days.get("linha-bloqueia@example.com")).containsExactly(Map.entry("09/05", List.of(BEFORE)), Map.entry("12/05", List.of(DUE)),
                Map.entry("15/05", List.of(LATE)), Map.entry("06/06", List.of("Boxe de Maria pode ser bloqueado em 11/06")), Map.entry("09/06", List.of(BEFORE)));

        var later = run("2027-06-11", "2027-06-30", day -> {}, "linha-livre@example.com");
        assertThat(later.get("linha-livre@example.com")).containsExactly(Map.entry("12/06", List.of(DUE)), Map.entry("15/06", List.of(LATE)),
                Map.entry("22/06", List.of(LATE)));
    }

    @Test
    @DisplayName("CA: quem paga em dia recebe um lembrete de cobrança, no máximo dois se pagar no dia do vencimento")
    void paidOnTime() {
        var t = tenant();
        UUID early = monthly(t, adult(t, "linha-antes@example.com"), "2027-05-02", "2027-05-12");
        UUID onDue = monthly(t, adult(t, "linha-nodia@example.com"), "2027-05-02", "2027-05-12");

        var days = run("2027-05-02", "2027-06-01", day -> {
            if (day.equals(LocalDate.parse("2027-05-10"))) adminJdbc().update("update charge set status = 'PAID' where id = ?", early);
            if (day.equals(LocalDate.parse("2027-05-13"))) adminJdbc().update("update charge set status = 'PAID' where id = ?", onDue);
        }, "linha-antes@example.com", "linha-nodia@example.com");

        assertThat(days.get("linha-antes@example.com")).containsExactly(Map.entry("09/05", List.of(BEFORE)));
        assertThat(days.get("linha-nodia@example.com")).containsExactly(Map.entry("09/05", List.of(BEFORE)), Map.entry("12/05", List.of(DUE)));
    }
}
