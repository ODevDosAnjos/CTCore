package br.com.ctcore.platform;

import static br.com.ctcore.TestText.withoutRandom;
import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.identity.Codes;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class PlatformAlertsIT extends PlatformBase {
    static final String DOCUMENT = "11222333000181";
    static final String PHONE = "21988887777";
    static final String PAYER = "pagador@exemplo.test";

    private UUID refunded() {
        UUID r = org("Reembolsada", "2026-10-01T12:00:00Z");
        subscription(r, "CANCELED", "2026-11-20T12:00:00Z");
        invoice(r, "2026-11-15", 15000, "REFUNDED", "2026-11-16T12:00:00Z");
        raw("insert into subscription_refund (organization_id, invoice_id, holder_document_hash, phone_hash, payer_hash, refunded_at) "
                + "values (?, (select id from subscription_invoice where organization_id = ?), ?, ?, ?, '2026-11-20T12:00:00Z'::timestamptz)",
                r, r, Codes.hash(DOCUMENT), Codes.hash(PHONE), Codes.hash(PAYER));
        return r;
    }

    private UUID coordinatorPhone(UUID org, String phone) {
        UUID account = UUID.randomUUID();
        admin.update("insert into account (id, email, name, status, phone) values (?, ?, 'Coord', 'ACTIVE', ?)", account, account + "@example.test", phone);
        admin.update("insert into account_link (id, account_id, organization_id, role, status) values (gen_random_uuid(), ?, ?, 'COORDINATOR', 'ACTIVE')", account, org);
        return account;
    }

    @Test
    @DisplayName("RN-PNL-05: CA7: cadastro novo que repete documento, telefone do Coordenador ou pagador de quem teve reembolso vira alerta com o mês; os outros não")
    void refundRepeat() {
        refunded();
        UUID byDocument = org("Mesmo CNPJ", "2026-12-10T12:00:00Z");
        admin.update("update organization set holder_document = '11222333000181' where id = ?", byDocument);
        UUID byPhone = org("Mesmo telefone", "2026-12-11T12:00:00Z");
        coordinatorPhone(byPhone, "(21) 98888-7777");
        UUID byPayer = org("Mesmo pagador", "2026-12-12T12:00:00Z");
        admin.update("update organization set billing_email = 'Pagador@Exemplo.test' where id = ?", byPayer);
        UUID other = org("Sem coincidência", "2026-12-13T12:00:00Z");
        admin.update("update organization set holder_document = '99999999000191', billing_email = 'outro@exemplo.test' where id = ?", other);
        coordinatorPhone(other, "21 90000-0000");
        UUID old = org("Antiga", "2026-10-20T12:00:00Z");
        admin.update("update organization set holder_document = ? where id = ?", DOCUMENT, old);

        var alerts = read().alerts();
        assertThat(alerts).extracting(a -> a.kind() + ":" + a.organizationName() + ":" + a.month())
                .containsExactlyInAnyOrder("REFUND_REPEAT:Mesmo CNPJ:2026-11", "REFUND_REPEAT:Mesmo telefone:2026-11", "REFUND_REPEAT:Mesmo pagador:2026-11");
    }

    @Test
    @DisplayName("RN-PNL-05: CA8: 6 ou mais mudanças de vaga de Administrador em 48 horas viram alerta com a quantidade; 2 não")
    void seatSwap() {
        UUID many = org("Muitas trocas", "2026-01-01T12:00:00Z"), few = org("Poucas trocas", "2026-01-01T12:00:00Z"), old = org("Trocas antigas", "2026-01-01T12:00:00Z");
        for (int i = 0; i < 6; i++) admin.update("insert into admin_seat_log (organization_id, seats, occurred_at) values (?, ?, '2026-12-15T12:00:00Z'::timestamptz)", many, i);
        for (int i = 0; i < 2; i++) admin.update("insert into admin_seat_log (organization_id, seats, occurred_at) values (?, ?, '2026-12-15T12:00:00Z'::timestamptz)", few, i);
        for (int i = 0; i < 6; i++) admin.update("insert into admin_seat_log (organization_id, seats, occurred_at) values (?, ?, '2026-12-10T12:00:00Z'::timestamptz)", old, i);

        assertThat(read().alerts()).extracting(a -> a.kind() + ":" + a.organizationName() + ":" + a.quantity()).containsExactly("SEAT_SWAP:Muitas trocas:6");
    }

    @Test
    @DisplayName("RN-PNL-05: CA9: divergência e falha de webhook abertas aparecem uma vez por organização e tipo, com o nome; a resolvida não")
    void paymentAlerts() {
        UUID a = org("Org A", "2026-01-01T12:00:00Z"), b = org("Org B", "2026-01-01T12:00:00Z");
        for (UUID o : List.of(a, b)) {
            raw("insert into payment_alert (id, organization_id, unit_id, attempt_id, kind, detail, created_at) values (?, ?, ?, ?, 'DIVERGENCE', 'x', '2026-12-14T12:00:00Z'::timestamptz)", UUID.randomUUID(), o, UUID.randomUUID(), UUID.randomUUID());
            raw("insert into payment_alert (id, organization_id, unit_id, attempt_id, kind, detail, created_at) values (?, ?, ?, ?, 'DIVERGENCE', 'y', '2026-12-15T12:00:00Z'::timestamptz)", UUID.randomUUID(), o, UUID.randomUUID(), UUID.randomUUID());
        }
        raw("insert into payment_alert (id, organization_id, unit_id, attempt_id, kind, detail, created_at) values (?, ?, ?, ?, 'WEBHOOK_FAILURE', 'x', '2026-12-15T12:00:00Z'::timestamptz)", UUID.randomUUID(), a, UUID.randomUUID(), UUID.randomUUID());
        raw("insert into payment_alert (id, organization_id, unit_id, attempt_id, kind, detail, created_at, resolved_at) values (?, ?, ?, ?, 'WEBHOOK_FAILURE', 'x', '2026-12-15T12:00:00Z'::timestamptz, '2026-12-15T13:00:00Z'::timestamptz)", UUID.randomUUID(), b, UUID.randomUUID(), UUID.randomUUID());

        assertThat(read().alerts()).extracting(x -> x.kind() + ":" + x.organizationName())
                .containsExactlyInAnyOrder("DIVERGENCE:Org A", "DIVERGENCE:Org B", "WEBHOOK_FAILURE:Org A");
    }

    @Test
    @DisplayName("RN-PNL-05 (issue 1191): CA14: uma linha por organização e tipo: divergência junto com a fatura paga em dobro, e só o reembolso mais recente")
    void onePerOrganizationAndKind() {
        UUID a = org("Org A", "2026-01-01T12:00:00Z");
        raw("insert into payment_alert (id, organization_id, unit_id, attempt_id, kind, detail, created_at) values (?, ?, ?, ?, 'DIVERGENCE', 'x', '2026-12-14T12:00:00Z'::timestamptz)",
                UUID.randomUUID(), a, UUID.randomUUID(), UUID.randomUUID());
        duplicate(a, "APPROVED");
        duplicate(a, "APPROVED");
        refunded();
        UUID second = org("Reembolsada antes", "2026-08-01T12:00:00Z");
        invoice(second, "2026-08-05", 15000, "REFUNDED", "2026-08-05T12:00:00Z");
        raw("insert into subscription_refund (organization_id, invoice_id, holder_document_hash, phone_hash, refunded_at) "
                + "values (?, (select id from subscription_invoice where organization_id = ?), ?, ?, '2026-08-10T12:00:00Z'::timestamptz)", second, second, Codes.hash("99999999000191"), Codes.hash(PHONE));
        UUID repeat = org("Voltou", "2026-12-10T12:00:00Z");
        admin.update("update organization set holder_document = ? where id = ?", DOCUMENT, repeat);
        coordinatorPhone(repeat, PHONE);

        assertThat(read().alerts()).extracting(x -> x.kind() + ":" + x.organizationName() + ":" + x.month())
                .containsExactly("DIVERGENCE:Org A:null", "REFUND_REPEAT:Voltou:2026-11");
        assertThat(read().health().openDivergences()).isEqualTo(3);
    }

    @Test
    @DisplayName("RN-PNL-01: CA10: a resposta lida como texto não traz documento, telefone, e-mail nem dado de aluno")
    void noPersonalData() throws Exception {
        refunded();
        UUID n = org("Mesmo CNPJ", "2026-12-10T12:00:00Z");
        admin.update("update organization set holder_document = ?, billing_email = ? where id = ?", DOCUMENT, PAYER, n);
        coordinatorPhone(n, "(21) 98888-7777");
        raw("insert into student (id, organization_id, registered_unit_id, name, name_key, birth_date, cpf, email, phone, postal_code, street, number, district, city, state) "
                + "values (?, ?, ?, 'Aluno Sigiloso', 'aluno sigiloso', date '2010-01-01', '12345678909', 'aluno.sigiloso@example.test', '21977776666', '20000000', 'Rua', '1', 'Centro', 'Rio', 'RJ')",
                UUID.randomUUID(), n, UUID.randomUUID());

        String text = new ObjectMapper().findAndRegisterModules().writeValueAsString(read());
        assertThat(withoutRandom(text)).contains("Mesmo CNPJ").doesNotContain(DOCUMENT, "11.222", "98888", "21988887777", PAYER, "pagador", "Sigiloso", "12345678909", "77776666");
    }
}
