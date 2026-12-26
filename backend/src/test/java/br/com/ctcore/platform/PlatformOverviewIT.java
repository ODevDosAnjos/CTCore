package br.com.ctcore.platform;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class PlatformOverviewIT extends PlatformBase {
    @Test
    @DisplayName("RF-PNL-01: CA3: receita prevista do mês sem as reembolsadas, variação sobre o mês anterior, pagantes, cadastros e cancelamentos")
    void revenue() {
        UUID a = org("A", "2026-10-01T12:00:00Z"), b = org("B", "2026-10-01T12:00:00Z"), c = org("C", "2026-10-01T12:00:00Z");
        UUID d = org("D", "2026-12-10T12:00:00Z"), e = org("E", "2026-10-01T12:00:00Z");
        subscription(a, "ACTIVE", null);
        subscription(b, "OVERDUE", null);
        subscription(c, "CANCEL_SCHEDULED", null);
        subscription(d, "CANCELED", "2026-12-12T12:00:00Z");
        subscription(e, "AWAITING_PAYMENT", null);
        invoice(a, "2026-12-05", 10000, "PAID", "2026-12-05T12:00:00Z");
        invoice(b, "2026-12-20", 20000, "OPEN", null);
        invoice(c, "2026-12-31", 30000, "OPEN", null);
        invoice(d, "2026-12-11", 5000, "REFUNDED", "2026-12-11T12:00:00Z");
        invoice(a, "2026-11-30", 30000, "PAID", "2026-11-30T12:00:00Z");

        var r = read().revenue();
        assertThat(r.forecastCents()).isEqualTo(60000);
        assertThat(r.previousForecastCents()).isEqualTo(30000);
        assertThat(r.variationPercent()).isEqualTo(100.0);
        assertThat(r.payingOrganizations()).isEqualTo(3);
        assertThat(r.signups()).isEqualTo(1);
        assertThat(r.cancellations()).isEqualTo(1);
        // Sem mês anterior, não há variação.
        assertThat(read("2026-09-10T15:00:00Z").revenue().variationPercent()).isNull();
    }

    @Test
    @DisplayName("RF-PNL-01: CA4: funil dos últimos 30 dias, percentual sobre as aberturas e zero quando elas são zero")
    void funnel() {
        assertThat(read().funnel().steps()).extracting(s -> s.count() + "/" + s.percent()).containsExactly("0/0.0", "0/0.0", "0/0.0", "0/0.0");
        for (String t : List.of("2026-12-10T12:00:00Z", "2026-12-11T12:00:00Z", "2026-12-12T12:00:00Z", "2026-12-13T12:00:00Z", "2026-10-01T12:00:00Z")) {
            admin.update("insert into funnel_event (kind, occurred_at) values ('DEMO_OPENED', ?::timestamptz)", t);
        }
        admin.update("insert into funnel_event (kind, occurred_at) values ('SIGNUP_CLICKED', '2026-12-14T12:00:00Z'), ('SIGNUP_CLICKED', '2026-10-01T12:00:00Z')");
        UUID a = org("A", "2026-12-14T12:00:00Z"), b = org("B", "2026-12-15T12:00:00Z");
        org("Antiga", "2026-09-01T12:00:00Z");
        invoice(a, "2026-12-14", 15000, "PAID", "2026-12-15T12:00:00Z");
        invoice(a, "2026-12-30", 15000, "PAID", "2026-12-16T12:00:00Z");
        invoice(b, "2026-12-15", 15000, "OPEN", null);
        var antiga = org("Pagou antes", "2026-08-01T12:00:00Z");
        invoice(antiga, "2026-09-01", 15000, "PAID", "2026-09-02T12:00:00Z");

        assertThat(read().funnel().periodDays()).isEqualTo(30);
        assertThat(read().funnel().steps()).extracting(s -> s.key() + ":" + s.count() + "/" + s.percent())
                .containsExactly("DEMO_OPENED:4/100.0", "SIGNUP_CLICKED:1/25.0", "SIGNUPS:2/50.0", "PAID:1/25.0");
    }

    @Test
    @DisplayName("RF-PNL-01: CA5: uso do produto só com acesso da gestão em 7 dias, alunos ativos e cobranças pagas no mês, de todas as organizações")
    void usage() {
        UUID o1 = org("O1", "2026-01-01T12:00:00Z"), o2 = org("O2", "2026-01-01T12:00:00Z"), o3 = org("O3", "2026-01-01T12:00:00Z");
        link(o1, "COORDINATOR", "2026-12-14T12:00:00Z");
        link(o1, "ADMINISTRATOR", "2026-12-15T12:00:00Z");
        link(o2, "TEACHER", "2026-12-08T12:00:00Z");
        link(o3, "STUDENT", "2026-12-15T12:00:00Z");
        UUID s1 = UUID.randomUUID(), s2 = UUID.randomUUID(), s3 = UUID.randomUUID();
        modality(o1, s1, "ACTIVE");
        modality(o2, s2, "ACTIVE");
        modality(o2, s3, "ENDED");
        payment(o1, "CONFIRMED", "2026-12-02T12:00:00Z");
        payment(o2, "CONFIRMED", "2026-12-15T12:00:00Z");
        payment(o2, "CONFIRMED", "2026-11-28T12:00:00Z");
        payment(o2, "REFUNDED", "2026-12-05T12:00:00Z");

        var u = read().usage();
        assertThat(u.activeOrganizations7d()).isEqualTo(1);
        assertThat(u.activeStudents()).isEqualTo(2);
        assertThat(u.paidChargesMonth()).isEqualTo(2);
    }

    @Test
    @DisplayName("RF-PNL-01: CA6: fila só PENDING, falhas de webhook só de hoje (Brasília) e divergências só as abertas")
    void health() {
        for (String st : List.of("PENDING", "PENDING", "FAILED", "SENT")) {
            admin.update("insert into email_message (to_email, template, subject, status) values ('x@example.test', 'INVITE', 's', ?)", st);
        }
        UUID o = org("O", "2026-01-01T12:00:00Z");
        alert(o, "WEBHOOK_FAILURE", "2026-12-16T03:30:00Z", null); // 00:30 de hoje em Brasília
        alert(o, "WEBHOOK_FAILURE", "2026-12-16T02:30:00Z", null); // 23:30 de ontem
        alert(o, "DIVERGENCE", "2026-12-01T12:00:00Z", null);
        alert(o, "DIVERGENCE", "2026-12-02T12:00:00Z", "2026-12-03T12:00:00Z");

        var h = read().health();
        assertThat(h.emailQueue()).isEqualTo(2);
        assertThat(h.webhookFailuresToday()).isEqualTo(1);
        assertThat(h.openDivergences()).isEqualTo(1);
        assertThat(h.errorsPerHour()).isGreaterThanOrEqualTo(0);
    }

    private void link(UUID org, String role, String lastAccess) {
        UUID account = UUID.randomUUID();
        admin.update("insert into account (id, email, name, status) values (?, ?, 'P', 'ACTIVE')", account, account + "@example.test");
        admin.update("insert into account_link (id, account_id, organization_id, role, status, last_access_at) values (gen_random_uuid(), ?, ?, ?, 'ACTIVE', ?::timestamptz)",
                account, org, role, lastAccess);
    }

    private void modality(UUID org, UUID student, String status) {
        raw("insert into enrollment_modality (id, organization_id, enrollment_id, student_id, unit_id, modality_id, primary_class_id, plan_id, status, started_at, ended_at) "
                + "values (?, ?, ?, ?, ?, ?, ?, ?, ?, now(), case when ?::text = 'ENDED' then now() end)", UUID.randomUUID(), org, UUID.randomUUID(), student, UUID.randomUUID(),
                UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), status, status);
    }

    private void payment(UUID org, String status, String paidAt) {
        raw("insert into payment (id, organization_id, charge_id, student_id, unit_id, amount_cents, method, origin, paid_at, status) values (?, ?, ?, ?, ?, 100, 'CASH', 'MANAGEMENT', ?::timestamptz, ?)",
                UUID.randomUUID(), org, UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), paidAt, status);
    }

    private void alert(UUID org, String kind, String createdAt, String resolvedAt) {
        raw("insert into payment_alert (id, organization_id, unit_id, attempt_id, kind, detail, created_at, resolved_at) values (?, ?, ?, ?, ?, 'x', ?::timestamptz, ?::timestamptz)",
                UUID.randomUUID(), org, UUID.randomUUID(), UUID.randomUUID(), kind, createdAt, resolvedAt);
    }
}
