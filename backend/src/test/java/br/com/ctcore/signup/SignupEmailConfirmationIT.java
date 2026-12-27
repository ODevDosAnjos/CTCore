package br.com.ctcore.signup;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.integration.Outbox;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;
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
    @DisplayName("RF-CAD-02: CA2: o link confirma uma vez; repetido, errado ou vencido dá o mesmo erro e nada muda")
    void confirmsOnce() throws Exception {
        String code = code(0);
        assertThat(confirm(code)).isEqualTo(200);
        assertThat(confirmed()).isTrue();
        assertThat(admin.queryForObject("select used_at is not null from signup_confirmation", Boolean.class)).isTrue();
        assertThat(confirmCode(code)).isEqualTo("CONFIRMATION_INVALID");
        assertThat(confirmCode("errado")).isEqualTo("CONFIRMATION_INVALID");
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
        assertThat(mvc.perform(MockMvcRequestBuilders.get(BASE + "/" + other + "/email-status").secure(true)).andReturn().getResponse().getStatus()).isEqualTo(404);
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
