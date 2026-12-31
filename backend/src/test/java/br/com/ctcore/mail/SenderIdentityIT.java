package br.com.ctcore.mail;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.db.PostgresIT;
import br.com.ctcore.integration.Outbox;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

/** Issue 1289 (RN-COM-10): who signs each e-mail, with the data of the right academy. */
class SenderIdentityIT extends PostgresIT {
    @Autowired EmailService email;
    @Autowired EmailRetryJob job;
    @Autowired Outbox outbox;
    final JdbcTemplate admin = adminJdbc();

    @BeforeEach
    void setup() {
        truncateAll();
        outbox.clear();
    }

    @AfterEach
    void clean() {
        truncateAll();
        outbox.clear();
    }

    private UUID academy(String name, String holder, String cnpj, String address, String city, String phone, String contact) {
        UUID id = UUID.randomUUID();
        admin.update("insert into organization (id, name, holder_document) values (?, ?, ?)", id, name, holder);
        admin.update("insert into unit (id, organization_id, name, short_name, cnpj, address, city, phone, email) values (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                UUID.randomUUID(), id, name, "u-" + id, cnpj, address, city, phone, contact);
        return id;
    }

    private Outbox.Message to(String address) {
        return outbox.list().stream().filter(m -> m.recipient().equals(address)).reduce((a, b) -> b).orElseThrow();
    }

    private void charge(UUID org, String address) {
        email.send(org, address, EmailTemplate.CHARGE_CREATED, "https://app.example/pagar/x", "Mensalidade", "R$ 100,00", "10/10/2026");
    }

    @Test
    @DisplayName("RN-COM-10: remetente, resposta e rodapé são os da academia do e-mail; CNPJ, CPF do titular ou nenhum; o que falta não aparece")
    void eachAcademySignsItsOwn() {
        UUID lion = academy("Academia Leão", "12345678909", "00000000000191", "Rua das Palmeiras, 10", "Rio de Janeiro", "2190000000" + "0", "contato@leao.example");
        UUID tiger = academy("Academia Tigre", "12345678909", null, null, null, "2133330000", "contato@tigre.example");
        UUID bare = academy("Academia Nova", null, null, null, null, null, null);

        charge(lion, "a@example.test");
        charge(tiger, "b@example.test");
        charge(bare, "c@example.test");

        var first = to("a@example.test");
        assertThat(first.from()).isEqualTo("Academia Leão");
        assertThat(first.replyTo()).isEqualTo("contato@leao.example");
        assertThat(first.content()).contains(">Academia Leão</p>",
                "Academia Leão · CNPJ 00.000.000/0001-91<br>Rua das Palmeiras, 10, Rio de Janeiro<br>(21) 90000-0000 · contato@leao.example").doesNotContain("123.456", "Tigre");
        assertThat(first.text()).startsWith("Academia Leão\n\n").contains("Pagar agora: https://app.example/pagar/x",
                "Academia Leão · CNPJ 00.000.000/0001-91\nRua das Palmeiras, 10, Rio de Janeiro\n(21) 90000-0000 · contato@leao.example\nfeito com ctcore");

        var second = to("b@example.test");
        assertThat(second.replyTo()).isEqualTo("contato@tigre.example");
        assertThat(second.text()).contains("Academia Tigre · CPF 123.456.789-09\n(21) 3333-0000 · contato@tigre.example").doesNotContain("Leão", "CNPJ");

        var third = to("c@example.test");
        assertThat(third.replyTo()).isNull();
        assertThat(third.text()).contains("\n\nAcademia Nova\nfeito com ctcore").doesNotContain("CNPJ", "CPF");
    }

    @Test
    @DisplayName("RN-COM-10: conta e plataforma assinam como CTCore; o comunicado leva o nome da academia sem os dados de cobrança; o nome não quebra o cabeçalho")
    void platformAndAnnouncement() {
        UUID org = academy("Academia\r\nBcc: x@example.test", null, "00000000000191", "Rua A, 1", "Niterói", null, "contato@leao.example");

        email.send("conta@example.test", EmailTemplate.PASSWORD_CHANGED);
        email.sendText(org, "gestor@example.test", EmailTemplate.NOTIFICATION_URGENT, "Aviso", "Há um aviso.");
        email.enqueue(org, List.of("aluno@example.test"), EmailTemplate.ANNOUNCEMENT, "Assunto", "Texto", null, false);
        job.run();

        assertThat(to("conta@example.test")).satisfies(m -> {
            assertThat(m.from()).isEqualTo("CTCore");
            assertThat(m.replyTo()).isNull();
            assertThat(m.text()).startsWith("CTCore\n\n");
        });
        assertThat(to("gestor@example.test").from()).isEqualTo("CTCore");
        var announced = to("aluno@example.test");
        assertThat(announced.from()).isEqualTo("Academia Bcc: x@example.test");
        assertThat(announced.replyTo()).isEqualTo("contato@leao.example");
        assertThat(announced.text()).startsWith("Academia Bcc: x@example.test\n\nTexto\n").doesNotContain("CNPJ", "Rua A");
        assertThat(admin.queryForObject("select count(*) from email_message where status = 'SENT' and body is null and body_text is null", Integer.class)).isEqualTo(3);
    }

    @Test
    @DisplayName("RNF-14: a fila guarda as duas versões até o envio, para uma nova tentativa sair igual")
    void queueKeepsBothVersions() {
        UUID org = academy("Academia Leão", null, null, null, null, null, null);
        var queued = email.queueContent(org, "a@example.test", EmailTemplate.PROOF_REFUSED, "Assunto",
                EmailContent.of("Motivo <ilegível>", new EmailContent.Button("Abrir o Financeiro", "https://app.example/portal/financeiro")));

        assertThat(queued.skipped()).isNull();
        assertThat(outbox.list()).isEmpty();
        assertThat(admin.queryForObject("select body from email_message where id = ?", String.class, queued.id())).contains("Motivo &lt;ilegível&gt;", "Academia Leão");
        assertThat(admin.queryForObject("select body_text from email_message where id = ?", String.class, queued.id())).contains("Motivo <ilegível>", "Abrir o Financeiro: ");

        job.run();
        assertThat(to("a@example.test").text()).contains("Motivo <ilegível>");
        assertThat(admin.queryForObject("select body_text from email_message where id = ?", String.class, queued.id())).isNull();
    }
}
