package br.com.ctcore.platform;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class PlatformOrganizationDetailPrivacyIT extends PlatformBase {
    @Test
    @DisplayName("RF-PNL-03: CA9: a resposta, lida como texto, não traz aluno, CPF inteiro, e-mail, telefone, endereço nem referência de cartão")
    void noPersonalData() throws Exception {
        UUID o = healthy("Privada");
        admin.update("update organization set holder_document = '12345678912' where id = ?", o);
        admin.update("update unit set address = 'Rua Secreta 99', phone = '21999990000', email = 'unidade@example.test' where organization_id = ?", o);
        admin.update("update account set phone = '21988880000'");
        admin.update("update subscription set card_reference = 'tok_cartao_secreto' where organization_id = ?", o);
        invoice(o, "2026-12-01", 28000, "PAID", "2026-12-02T12:00:00Z");
        admin.update("update subscription_invoice set gateway_charge_id = 'ch_secreta_123' where organization_id = ?", o);
        person(o, "Admin Visivel", "ADMINISTRATOR", "ACTIVE", admin.queryForObject("select id from unit where organization_id = ?", UUID.class, o));

        var mapper = new ObjectMapper().registerModule(new JavaTimeModule());
        String text = mapper.writeValueAsString(detail(o));
        assertThat(text).contains("***.***.***-12", "Coordenador de Privada", "Admin Visivel");
        assertThat(text).doesNotContain("12345678912", "123.456.789", "Aluno Ficticio", "example.test", "21999990000", "21988880000", "Rua Secreta", "tok_cartao_secreto",
                "ch_secreta_123", "@");
    }

    @Test
    @DisplayName("RF-PNL-03: CA10: ler a ficha não grava auditoria; relógio fixo nos limites de 14 e de 7 dias")
    void readOnlyAndLimits() {
        long before = admin.queryForObject("select count(*) from audit_log", Long.class);
        UUID thirteen = healthy("TrezeDias");
        admin.update("update account_link set last_access_at = '2026-12-03T12:00:00Z' where organization_id = ?", thirteen);
        UUID fourteen = healthy("CatorzeDias");
        admin.update("update account_link set last_access_at = '2026-12-02T12:00:00Z' where organization_id = ?", fourteen);
        UUID six = healthy("SeisDias");
        raw("update unit_settings set payment_account_reference = null, payment_lost_reason = 'DISCONNECTED', payment_status_at = '2026-12-10T12:00:00Z' where organization_id = ?", six);
        UUID seven = healthy("seteDias");
        raw("update unit_settings set payment_account_reference = null, payment_lost_reason = 'DISCONNECTED', payment_status_at = '2026-12-09T12:00:00Z' where organization_id = ?", seven);
        long mid = admin.queryForObject("select count(*) from audit_log", Long.class);

        assertThat(detail(thirteen).organization().risk().atRisk()).isFalse();
        assertThat(detail(fourteen).organization().risk().reasons()).containsExactly("NO_ACCESS");
        assertThat(detail(six).organization().risk().atRisk()).isFalse();
        assertThat(detail(seven).organization().risk().reasons()).containsExactly("MERCADO_PAGO");
        assertThat(admin.queryForObject("select count(*) from audit_log", Long.class)).isEqualTo(mid).isGreaterThanOrEqualTo(before);
    }
}
