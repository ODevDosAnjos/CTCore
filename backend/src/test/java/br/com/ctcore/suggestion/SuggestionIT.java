package br.com.ctcore.suggestion;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;

import br.com.ctcore.identity.Role;
import br.com.ctcore.integration.EmailSender;
import java.time.Instant;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

/** RF-AJU-06 (issue 797): enviar, validar, limite do dia, e-mail, situação e auditoria. */
class SuggestionIT extends SuggestionBase {
    static final String TEXT = "  Gostaria de um relatório de inadimplência por unidade.  ";

    @Autowired JdbcClient runtime;
    @MockitoSpyBean EmailSender sender;

    @Test
    @DisplayName("CA1: o Coordenador envia; 201, situação Recebida, texto aparado, conta e organização da sessão")
    void creates() throws Exception {
        var t = tenant();
        var who = staff(t, Role.COORDINATOR);
        var created = ok(post(body(TEXT), who), 201);
        assertThat(created.get("status").asText()).isEqualTo("RECEIVED");
        assertThat(created.get("text").asText()).isEqualTo(TEXT.strip());
        assertThat(created.get("area").asText()).isEqualTo("finance");
        var row = adminJdbc().queryForMap("select organization_id, account_id, status, body, created_at from suggestion where id = ?::uuid", created.get("id").asText());
        assertThat(row).containsEntry("organization_id", t.orgId()).containsEntry("account_id", who.accountId()).containsEntry("status", "RECEIVED").containsEntry("body", TEXT.strip());
        assertThat(((java.sql.Timestamp) row.get("created_at")).toInstant()).isEqualTo(NOON);
        ok(post(body(TEXT), staff(t, Role.ADMINISTRATOR)), 201);
    }

    @Test
    @DisplayName("CA3: texto curto, longo, em branco e área fora da lista dão 400 com o campo e nada é gravado")
    void validates() throws Exception {
        var who = staff(tenant(), Role.COORDINATOR);
        assertThat(ok(post(body("123456789"), who), 400).toString()).contains("\"text\"");
        assertThat(ok(post(body("x".repeat(1001)), who), 400).toString()).contains("\"text\"");
        assertThat(ok(post(body("             "), who), 400).toString()).contains("\"text\"");
        assertThat(ok(post(body("a".repeat(9) + "      "), who), 400).toString()).contains("\"text\"");
        for (String area : new String[] {"", "other", "Finance"}) assertThat(ok(post(Map.of("area", area, "text", TEXT), who), 400).toString()).contains("\"area\"");
        assertThat(ok(post("{\"text\":\"" + TEXT.strip() + "\"}", who), 400).toString()).contains("\"area\"");
        assertThat(count("select count(*) from suggestion")).isZero();
        ok(post(body("x".repeat(1000)), who), 201);
        ok(post(body("x".repeat(10)), who), 201);
    }

    @Test
    @DisplayName("CA4: a 11ª do dia dá 409, não grava nem envia; no dia seguinte volta; é por conta; o dia é o de Brasília")
    void limit() throws Exception {
        var t = tenant();
        var who = staff(t, Role.COORDINATOR);
        for (int i = 0; i < 10; i++) ok(post(body(TEXT), who), 201);
        outbox.clear();
        var r = post(body(TEXT), who);
        assertThat(r.getStatus()).isEqualTo(409);
        assertThat(r.getContentAsString()).contains("SUGGESTION_LIMIT_REACHED");
        assertThat(count("select count(*) from suggestion where account_id = ?", who.accountId())).isEqualTo(10);
        assertThat(outbox.list()).isEmpty();
        ok(post(body(TEXT), staff(t, Role.COORDINATOR)), 201);
        NOW.set(NOON.plusSeconds(24 * 3600));
        ok(post(body(TEXT), who), 201);
        // 23:30 de Brasília (02:30Z do dia seguinte) e 00:30 do dia seguinte (03:30Z) caem em dias diferentes.
        var late = staff(t, Role.ADMINISTRATOR);
        NOW.set(Instant.parse("2026-12-11T02:30:00Z"));
        for (int i = 0; i < 10; i++) ok(post(body(TEXT), late), 201);
        assertThat(post(body(TEXT), late).getStatus()).isEqualTo(409);
        NOW.set(Instant.parse("2026-12-11T03:30:00Z"));
        ok(post(body(TEXT), late), 201);
    }

    @Test
    @DisplayName("CA4: dez envios ao mesmo tempo gravam no máximo dez")
    void concurrent() throws Exception {
        var who = staff(tenant(), Role.COORDINATOR);
        var pool = java.util.concurrent.Executors.newFixedThreadPool(14);
        try {
            var futures = new java.util.ArrayList<java.util.concurrent.Future<Integer>>();
            for (int i = 0; i < 14; i++) futures.add(pool.submit(() -> post(body(TEXT), who).getStatus()));
            int created = 0;
            for (var f : futures) if (f.get() == 201) created++;
            assertThat(created).isEqualTo(10);
        } finally {
            pool.shutdownNow();
        }
        assertThat(count("select count(*) from suggestion where account_id = ?", who.accountId())).isEqualTo(10);
    }

    @Test
    @DisplayName("CA5: o e-mail vai ao endereço da plataforma com organização, conta, área e texto escapado; falha do envio não desfaz")
    void mail() throws Exception {
        var t = tenant();
        var who = staff(t, Role.COORDINATOR);
        ok(post(body("<b>negrito</b> & mais um texto"), who), 201);
        assertThat(outbox.list()).singleElement().satisfies(m -> {
            assertThat(m.recipient()).isEqualTo("sugestoes@ctcore.example");
            assertThat(m.subject()).isEqualTo("Nova sugestão da gestão");
            assertThat(m.content()).contains("Synthetic ", "Gestora Sintética", "Financeiro", "&lt;b&gt;negrito&lt;/b&gt; &amp; mais um texto").doesNotContain("<b>negrito");
        });
        outbox.clear();
        doThrow(new IllegalStateException("fora do ar")).when(sender).send(any(), any(), any());
        ok(post(body(TEXT), who), 201);
        assertThat(count("select count(*) from suggestion where account_id = ?", who.accountId())).isEqualTo(2);
    }

    @Test
    @DisplayName("CA8: o banco recusa situação fora das cinco; o papel operacional não altera o texto nem apaga; a mudança de situação aparece na lista")
    void status() throws Exception {
        var t = tenant();
        var who = staff(t, Role.COORDINATOR);
        var id = ok(post(body(TEXT), who), 201).get("id").asText();
        assertThatThrownBy(() -> adminJdbc().update("update suggestion set status = 'OPEN' where id = ?::uuid", id)).hasMessageContaining("suggestion_status_check");
        assertThatThrownBy(() -> runtime.sql("update suggestion set body = 'outro texto qualquer' where id = cast(:id as uuid)").param("id", id).update()).rootCause().hasMessageContaining("permission denied");
        assertThatThrownBy(() -> runtime.sql("delete from suggestion where id = cast(:id as uuid)").param("id", id).update()).rootCause().hasMessageContaining("permission denied");
        adminJdbc().update("update suggestion set status = 'IN_REVIEW' where id = ?::uuid", id);
        assertThat(ok(get("", who), 200).get("items").get(0).get("status").asText()).isEqualTo("IN_REVIEW");
    }

    @Test
    @DisplayName("CA9: a auditoria tem suggestion.created com área e situação e sem o texto")
    void audit() throws Exception {
        var t = tenant();
        var who = staff(t, Role.COORDINATOR);
        var id = ok(post(body("Texto secreto da sugestão para auditar"), who), 201).get("id").asText();
        var row = adminJdbc().queryForMap("select actor_id, entity_id, after_data::text as after from audit_log where organization_id = ? and action = 'suggestion.created'", t.orgId());
        assertThat(row).containsEntry("actor_id", who.accountId()).containsEntry("entity_id", id);
        assertThat((String) row.get("after")).contains("finance", "RECEIVED").doesNotContain("secreto");
    }
}
