package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.integration.Outbox;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** RN-COM-12: o lembrete sai com o texto da plataforma, mesmo para a organização que tinha texto próprio salvo (issue 920, D1). */
class ReminderCustomTextIT extends ReminderBase {
    @Autowired Outbox outbox;

    @BeforeEach
    void clearOutbox() {
        outbox.clear();
    }

    @AfterEach
    void cleanTexts() {
        adminJdbc().update("delete from text_model");
        adminJdbc().update("delete from account where email like 'texts-rem-%'");
    }

    private void custom(Tenant t, String key, String subject, String body) {
        UUID by = UUID.randomUUID();
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Gestora Sintética', 'ACTIVE')", by, "texts-rem-" + by + "@example.com");
        adminJdbc().update("insert into text_model (id, organization_id, key, subject, body, updated_by_account_id) values (?, ?, ?, ?, ?, ?)", UUID.randomUUID(), t.orgId(), key, subject, body, by);
    }

    private Outbox.Message sent(String to) {
        return outbox.list().stream().filter(m -> m.type() == Outbox.Type.EMAIL && m.recipient().equals(to)).findFirst().orElseThrow();
    }

    @Test
    @DisplayName("CA3: com uma linha em text_model o lembrete sai com o texto da plataforma e o link da cobrança no portal")
    void platformText() {
        var t = tenant();
        custom(t, "REMINDER_BEFORE", "Assunto de A", "Texto de A {nome}");
        UUID s = adult(t, "rem-custom-b@example.com");
        UUID c = charge(t, s, "2026-10-08", "OPEN");
        assertThat(job().runOnce()).isEqualTo(1);
        var m = sent("rem-custom-b@example.com");
        assertThat(m.subject()).isEqualTo("Lembrete: sua cobrança vence em breve");
        assertThat(m.content()).contains("Lembrete de cobrança: ", ", no valor de ", ", com vencimento em 08/10/2026.").doesNotContain("Texto de A");
        assertThat(m.content()).contains("Pagar agora", "https://app.test/portal/financeiro?cobranca=" + c).doesNotContain("Abrir o Link").doesNotContainIgnoringCase("taxa")
                .doesNotContainIgnoringCase("whatsapp");
    }
}
