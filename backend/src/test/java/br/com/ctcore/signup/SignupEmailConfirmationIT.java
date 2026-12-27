package br.com.ctcore.signup;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import br.com.ctcore.integration.Outbox;
import com.fasterxml.jackson.databind.JsonNode;
import com.zaxxer.hikari.HikariDataSource;
import java.sql.Connection;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;

/** RF-CAD-02 (issue 147): confirmação do e-mail do cadastro, relógio fixo e `truncate ... cascade` na limpeza. */
class SignupEmailConfirmationIT extends SignupBase {
    static final String BASE = "/api/v1/public/signup";
    @Autowired Outbox outbox;
    @Autowired HikariDataSource pool;
    UUID id;

    @BeforeEach
    void create() throws Exception {
        outbox.clear();
        id = UUID.fromString(read(post(BASE, body())).path("signupId").asText());
    }


    String code(int index) {
        List<Outbox.Message> mails = outbox.list();
        Matcher m = Pattern.compile("cadastro/confirmar-email/(\\S+)").matcher(mails.get(index).content());
        assertThat(m.find()).isTrue();
        return m.group(1);
    }

    int confirm(String code) throws Exception {
        return post(BASE + "/email/confirm", Map.of("code", code)).getResponse().getStatus();
    }

    String confirmCode(String code) throws Exception {
        return read(post(BASE + "/email/confirm", Map.of("code", code))).path("code").asText();
    }

    /** O link recusado: sempre 400 com o mesmo código; devolve os campos, que só trazem o cadastro quando dá para reenviar. */
    JsonNode refusedFields(String code) throws Exception {
        var r = post(BASE + "/email/confirm", Map.of("code", code));
        assertThat(r.getResponse().getStatus()).isEqualTo(400);
        assertThat(read(r).path("code").asText()).isEqualTo("CONFIRMATION_INVALID");
        return read(r).path("fields");
    }

    /** O link aceito, com o cadastro na resposta. */
    void leadsOn(String code) throws Exception {
        var r = post(BASE + "/email/confirm", Map.of("code", code));
        assertThat(r.getResponse().getStatus()).isEqualTo(200);
        assertThat(read(r)).isEqualTo(json.valueToTree(Map.of("signupId", id.toString())));
    }

    String resendable() {
        return "[{\"field\":\"signupId\",\"message\":\"" + id + "\"}]";
    }

    int resend() throws Exception {
        return post(BASE + "/" + id + "/email/resend", "").getResponse().getStatus();
    }

    boolean confirmed() {
        return admin.queryForObject("select email_confirmed_at is not null from signup", Boolean.class);
    }

    @Test
    @DisplayName("RF-CAD-02: CA1, CA10: o cadastro envia o link, guarda só o hash e registra data e IP")
    void sendsLink() {
        assertThat(outbox.list()).hasSize(1);
        assertThat(outbox.list().get(0).recipient()).isEqualTo("maria@exemplo.test");
        assertThat(outbox.list().get(0).content()).contains("Se não foi você quem começou este cadastro, ignore este e-mail."); // issue 1175 (D9)
        String code = code(0);
        var row = admin.queryForMap("select * from signup_confirmation");
        assertThat(row.get("code_hash")).isNotEqualTo(code);
        assertThat(row.get("sent_at")).isNotNull();
        assertThat(row.get("ip")).isNotNull();
        assertThat(confirmed()).isFalse();
    }

    @Test
    @DisplayName("RF-CAD-02: CA2 (#1199 CA1): o link confirma uma vez; aberto de novo leva ao mesmo cadastro e nada muda; código errado é recusado")
    void confirmsOnce() throws Exception {
        String code = code(0);
        assertThat(confirm(code)).isEqualTo(200);
        assertThat(confirmed()).isTrue();
        assertThat(admin.queryForObject("select used_at is not null from signup_confirmation", Boolean.class)).isTrue();
        String before = admin.queryForObject("select s.email_confirmed_at || '|' || c.used_at from signup s join signup_confirmation c on c.signup_id = s.id", String.class);
        clock.now = clock.now.plus(Duration.ofHours(25)); // também depois das 24 horas
        leadsOn(code);
        assertThat(admin.queryForObject("select s.email_confirmed_at || '|' || c.used_at from signup s join signup_confirmation c on c.signup_id = s.id", String.class)).isEqualTo(before);
        assertThat(confirmCode("errado")).isEqualTo("CONFIRMATION_INVALID");
    }

    @Test
    @DisplayName("#1199 CA1: o link trocado leva adiante depois que o novo confirmou, e o usado também depois de a academia nascer")
    void anyLinkOfAConfirmedSignup() throws Exception {
        clock.now = clock.now.plusSeconds(61);
        assertThat(resend()).isEqualTo(204);
        assertThat(refusedFields(code(0)).toString()).isEqualTo(resendable());
        leadsOn(code(1));
        leadsOn(code(0));
        paidByCard(id, "k");
        assertThat(count("organization")).isEqualTo(1);
        clock.now = clock.now.plus(Duration.ofDays(8));
        leadsOn(code(1));
    }

    @Test
    @DisplayName("#1199 CA2, CA3: o link vencido não confirma e traz o cadastro; o reenvio por ele obedece aos 60 s e à 1 hora depois do terceiro reenvio")
    void resendFromExpiredLink() throws Exception {
        String code = code(0);
        clock.now = clock.now.plus(Duration.ofHours(24)).plusSeconds(1);
        JsonNode fields = refusedFields(code);
        assertThat(fields.toString()).isEqualTo(resendable());
        assertThat(confirmed()).isFalse();
        assertThat(outbox.list()).hasSize(1); // abrir o link não envia nada
        String url = BASE + "/" + fields.path(0).path("message").asText() + "/email/resend";
        for (int i = 0; i < 4; i++) { // o envio de ontem já não conta
            assertThat(post(url, "").getResponse().getStatus()).as("envio " + i).isEqualTo(204);
            var early = post(url, "");
            assertThat(early.getResponse().getStatus()).isEqualTo(429);
            assertThat(read(early).path("fields").toString()).contains("retryAfterSeconds", i < 3 ? "60" : "3600");
            assertThat(refusedFields(code).toString()).isEqualTo(resendable()); // abrir de novo não zera a espera
            clock.now = clock.now.plusSeconds(61);
        }
        assertThat(post(url, "").getResponse().getStatus()).isEqualTo(429);
        assertThat(outbox.list()).hasSize(5);
        assertThat(outbox.list()).allSatisfy(m -> assertThat(m.recipient()).isEqualTo("maria@exemplo.test"));
        leadsOn(code(4));
    }

    @Test
    @DisplayName("#1199 CA4: código inventado e link de cadastro vencido são recusados igual, sem dizer de que cadastro são")
    void nothingToResend() throws Exception {
        String code = code(0);
        assertThat(refusedFields("inventado")).isEmpty();
        assertThat(refusedFields(" ")).isEmpty();
        assertThat(refusedFields(id.toString())).isEmpty(); // nem o próprio id serve de código
        clock.now = clock.now.plus(Duration.ofDays(8));
        assertThat(refusedFields(code)).isEmpty();
    }

    @Test
    @DisplayName("#1199 CA6: dois toques no mesmo link ao mesmo tempo levam os dois adiante")
    void simultaneous() throws Exception {
        String code = code(0);
        pool.getHikariConfigMXBean().setMaximumPoolSize(2); // nos testes o pool é de uma conexão, e um pedido esperaria o outro fora do banco
        try (var flows = Executors.newFixedThreadPool(2); Connection other = adminJdbc().getDataSource().getConnection()) {
            other.setAutoCommit(false);
            try (var st = other.prepareStatement("select 1 from signup where id = ? for update")) {
                st.setObject(1, id);
                st.execute();
            }
            List<Future<Integer>> running = new ArrayList<>();
            try {
                for (int i = 1; i <= 2; i++) {
                    int waiting = i;
                    running.add(flows.submit(() -> confirm(code)));
                    await("toque " + i + " parado na trava").atMost(Duration.ofSeconds(20)).pollInterval(Duration.ofMillis(20)).until(() -> admin.queryForObject(
                            "select count(*) from pg_stat_activity where usename = 'ctcore_app' and wait_event_type = 'Lock'", Integer.class) == waiting);
                }
            } finally {
                other.rollback();
            }
            for (Future<Integer> f : running) assertThat(f.get(30, TimeUnit.SECONDS)).isEqualTo(200);
        } finally {
            pool.getHikariConfigMXBean().setMaximumPoolSize(1);
            pool.getHikariPoolMXBean().softEvictConnections();
        }
        assertThat(confirmed()).isTrue();
    }

    @Test
    @DisplayName("RF-CAD-02: CA2: link vencido (24 h) não confirma")
    void expired() throws Exception {
        String code = code(0);
        clock.now = clock.now.plus(Duration.ofHours(24)).plusSeconds(1);
        assertThat(confirm(code)).isEqualTo(400);
        assertThat(confirmed()).isFalse();
    }

    @Test
    @DisplayName("RF-CAD-02: CA4, CA5: reenvio só após 60 s, 3 reenvios, depois 1 hora; só o último link vale")
    void resendRules() throws Exception {
        var early = post(BASE + "/" + id + "/email/resend", "");
        assertThat(early.getResponse().getStatus()).isEqualTo(429);
        assertThat(read(early).path("fields").toString()).contains("retryAfterSeconds", "60");
        for (int i = 0; i < 3; i++) {
            clock.now = clock.now.plusSeconds(61);
            assertThat(resend()).isEqualTo(204);
        }
        assertThat(outbox.list()).hasSize(4);
        clock.now = clock.now.plusSeconds(61);
        var blocked = post(BASE + "/" + id + "/email/resend", "");
        assertThat(blocked.getResponse().getStatus()).isEqualTo(429);
        assertThat(read(blocked).path("fields").toString()).contains("3539");
        assertThat(confirm(code(0))).isEqualTo(400);
        assertThat(confirm(code(2))).isEqualTo(400);
        clock.now = clock.now.plus(Duration.ofHours(1));
        assertThat(resend()).isEqualTo(204);
        assertThat(confirm(code(3))).isEqualTo(400);
        assertThat(confirm(code(4))).isEqualTo(200);
        assertThat(count("signup_confirmation")).isEqualTo(5);
    }

    @Test
    @DisplayName("RF-CAD-02: CA3, CA6: o estado só traz o e-mail mascarado e se está confirmado")
    void status() throws Exception {
        var r = mvc.perform(MockMvcRequestBuilders.get(BASE + "/" + id + "/email-status").secure(true)).andReturn();
        assertThat(r.getResponse().getStatus()).isEqualTo(200);
        var json = read(r);
        assertThat(json.path("confirmed").asBoolean()).isFalse();
        assertThat(json.path("emailMasked").asText()).isEqualTo("m***@exemplo.test");
        assertThat(json.path("resendsLeft").asInt()).isEqualTo(3);
        assertThat(json.size()).isEqualTo(4);
        assertThat(json.path("resendWaitSeconds").asInt()).isEqualTo(60);
        assertThat(r.getResponse().getContentAsString()).doesNotContain(DOCUMENT, "11912345678", "Maria");
        confirm(code(0));
        assertThat(read(mvc.perform(MockMvcRequestBuilders.get(BASE + "/" + id + "/email-status").secure(true)).andReturn()).path("confirmed").asBoolean()).isTrue();
    }

    @Test
    @DisplayName("RF-CAD-02: CA7: cadastro inexistente ou vencido dá 404 igual em estado, confirmação e reenvio")
    void notFound() throws Exception {
        String code = code(0);
        UUID other = UUID.randomUUID();
        var unknown = mvc.perform(MockMvcRequestBuilders.get(BASE + "/" + other + "/email-status").secure(true)).andReturn();
        assertThat(unknown.getResponse().getStatus()).isEqualTo(404);
        assertThat(unknown.getResponse().getContentAsString()).doesNotContain("@", "emailMasked"); // #1199 CA5
        assertThat(post(BASE + "/" + other + "/email/resend", "").getResponse().getStatus()).isEqualTo(404);
        clock.now = clock.now.plus(Duration.ofDays(8));
        assertThat(mvc.perform(MockMvcRequestBuilders.get(BASE + "/" + id + "/email-status").secure(true)).andReturn().getResponse().getStatus()).isEqualTo(404);
        assertThat(resend()).isEqualTo(404);
        assertThat(confirm(code)).isEqualTo(400);
        assertThat(confirmed()).isFalse();
    }

    @Test
    @DisplayName("RF-CAD-02: CA6: sem CSRF dá 403 e o 31º pedido do IP na hora dá 429")
    void security() throws Exception {
        var noCsrf = mvc.perform(MockMvcRequestBuilders.post(BASE + "/email/confirm").secure(true)
                .contentType(org.springframework.http.MediaType.APPLICATION_JSON).content("{\"code\":\"x\"}")).andReturn();
        assertThat(noCsrf.getResponse().getStatus()).isEqualTo(403);
        for (int i = 0; i < 30; i++) confirm("x" + i);
        assertThat(confirm("y")).isEqualTo(429);
    }

    @Test
    @DisplayName("RF-CAD-02: CA11: e-mail que já tem conta recebe a mesma resposta e o mesmo envio")
    void sameAnswerForKnownEmail() throws Exception {
        admin.update("insert into account (id, email, status) values (gen_random_uuid(), 'conhecido@exemplo.test', 'ACTIVE')");
        var b = body();
        b.put("email", "conhecido@exemplo.test");
        var r = post(BASE, b);
        assertThat(r.getResponse().getStatus()).isEqualTo(201);
        assertThat(outbox.list()).hasSize(2);
        assertThat(count("signup_confirmation")).isEqualTo(2);
    }
}
