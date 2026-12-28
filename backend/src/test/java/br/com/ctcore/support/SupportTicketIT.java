package br.com.ctcore.support;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;

import br.com.ctcore.identity.Role;
import br.com.ctcore.integration.EmailSender;
import java.time.Instant;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

/** RF-AJU-05 (issue 134): saving, validating, e-mail, audit, daily limit and subscription. */
class SupportTicketIT extends SupportTicketBase {
    @MockitoSpyBean EmailSender sender;

    @Test
    @DisplayName("RF-AJU-05, RN-SUP-01: CA1: o servidor grava organização, conta, perfil, tela, código e texto da sessão")
    void creates() throws Exception {
        var t = tenant();
        for (Role role : new Role[] {Role.COORDINATOR, Role.ADMINISTRATOR, Role.TEACHER}) {
            var who = staff(t, role);
            var id = ok(post(body("/alunos", "abc-123", "  Não consigo salvar.  "), who), 201).get("id").asText();
            var row = adminJdbc().queryForMap("select organization_id, account_id, role, screen, error_code, message from support_ticket where id = ?::uuid", id);
            assertThat(row).containsEntry("organization_id", t.orgId()).containsEntry("account_id", who.accountId()).containsEntry("role", role.name())
                    .containsEntry("screen", "/alunos").containsEntry("error_code", "abc-123").containsEntry("message", "Não consigo salvar.");
        }
    }

    @Test
    @DisplayName("RN-SUP-04: CA2: texto vazio é aceito; texto longo, tela ou código fora do formato dão 400 e nada é gravado")
    void validates() throws Exception {
        var who = staff(tenant(), Role.COORDINATOR);
        assertThat(ok(post(body("/", null, "x".repeat(2001)), who), 400).toString()).contains("\"message\"");
        for (String screen : new String[] {null, "", "alunos", "/alunos?nome=ana", "/" + "a".repeat(200)}) {
            assertThat(ok(post(body(screen, null, null), who), 400).toString()).contains("\"screen\"");
        }
        for (String code : new String[] {"", "a b", "a".repeat(65)}) assertThat(ok(post(body("/", code, null), who), 400).toString()).contains("\"errorCode\"");
        assertThat(count("select count(*) from support_ticket")).isZero();
        var id = ok(post(body("/", null, "   "), who), 201).get("id").asText();
        assertThat(adminJdbc().queryForMap("select error_code, message from support_ticket where id = ?::uuid", id)).containsEntry("error_code", null).containsEntry("message", null);
        ok(post(body("/", null, "x".repeat(2000)), who), 201);
    }

    @Test
    @DisplayName("RN-SUP-01: CA4: auditoria sem o texto e e-mail ao suporte com quem, onde e o quê; falha do envio não desfaz")
    void auditAndMail() throws Exception {
        var t = tenant();
        var who = staff(t, Role.TEACHER);
        var id = ok(post(body("/agenda", "trace-9", "<b>segredo</b> do texto"), who), 201).get("id").asText();
        var row = adminJdbc().queryForMap("select actor_id, entity_id, after_data::text as after from audit_log where organization_id = ? and action = 'support_ticket.created'", t.orgId());
        assertThat(row).containsEntry("actor_id", who.accountId()).containsEntry("entity_id", id);
        assertThat((String) row.get("after")).contains("/agenda", "trace-9").doesNotContain("segredo");
        assertThat(outbox.list()).singleElement().satisfies(m -> {
            assertThat(m.recipient()).isEqualTo("suporte@ctcore.example");
            assertThat(m.subject()).isEqualTo("Novo chamado de suporte");
            assertThat(m.content()).contains("Synthetic ", "Pessoa Sintética", "sup-" + who.accountId() + "@example.com", "Professor", "/agenda", "trace-9",
                    "&lt;b&gt;segredo&lt;/b&gt; do texto").doesNotContain("<b>segredo");
        });
        doThrow(new IllegalStateException("fora do ar")).when(sender).send(any(), any(), any());
        ok(post(body("/", null, null), who), 201);
        assertThat(count("select count(*) from support_ticket where account_id = ?", who.accountId())).isEqualTo(2);
    }

    @Test
    @DisplayName("CA7: o 11º do dia dá 409 sem gravar nem enviar; no dia seguinte de Brasília volta")
    void limit() throws Exception {
        var who = staff(tenant(), Role.ADMINISTRATOR);
        NOW.set(Instant.parse("2026-12-11T02:30:00Z"));
        for (int i = 0; i < 10; i++) ok(post(body("/", null, null), who), 201);
        outbox.clear();
        var r = post(body("/", null, null), who);
        assertThat(r.getStatus()).isEqualTo(409);
        assertThat(r.getContentAsString()).contains("SUPPORT_TICKET_LIMIT_REACHED");
        assertThat(count("select count(*) from support_ticket where account_id = ?", who.accountId())).isEqualTo(10);
        assertThat(outbox.list()).isEmpty();
        NOW.set(Instant.parse("2026-12-11T03:30:00Z"));
        ok(post(body("/", null, null), who), 201);
    }

    @Test
    @DisplayName("CA8: com a assinatura em Somente leitura ou Suspensa o chamado é aberto")
    void subscription() throws Exception {
        for (String status : new String[] {"READ_ONLY", "SUSPENDED"}) {
            var t = tenant();
            adminJdbc().update("insert into subscription (organization_id, status, cycle_start, cycle_end, cycle_anchor_day, status_changed_at, activated_at) "
                    + "values (?, ?, date '2026-12-01', date '2027-01-01', 1, now(), '2026-10-01T12:00:00Z')", t.orgId(), status);
            ok(post(body("/", null, null), staff(t, Role.COORDINATOR)), 201);
        }
    }
}
