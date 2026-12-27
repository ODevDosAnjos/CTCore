package br.com.ctcore.mail;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.Properties;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** RN-COM-12: textos da plataforma e preenchimento em uma passada, sem banco. */
class TextModelsTest {
    @Test
    @DisplayName("Os textos da plataforma existem e só usam campos que o próprio modelo aceita")
    void catalogAndPlatformTexts() throws Exception {
        var messages = new Properties();
        try (var in = new InputStreamReader(getClass().getResourceAsStream("/messages.properties"), StandardCharsets.UTF_8)) {
            messages.load(in);
        }
        for (TextModel m : TextModel.values()) {
            String subject = messages.getProperty("text." + m.name() + ".subject");
            String body = messages.getProperty("text." + m.name() + ".body");
            assertThat(subject).as(m.name()).isNotBlank();
            assertThat(body).as(m.name()).isNotNull();
            var values = m.fields.stream().collect(java.util.stream.Collectors.toMap(f -> f, f -> "x"));
            assertThat(TextModels.fill(subject + body, values)).as(m.name()).doesNotContain("{", "}");
        }
    }

    @Test
    @DisplayName("CA7: o preenchimento é em uma passada: o valor de um campo não é lido como modelo e campo sem valor fica como está")
    void fill() {
        assertThat(TextModels.fill("Olá, {nome}: {valor}. {link_pagamento}", Map.of("nome", "Maria {valor}", "valor", "R$ 150,00", "link_pagamento", "")))
                .isEqualTo("Olá, Maria {valor}: R$ 150,00. ");
        assertThat(TextModels.fill("{turma} $1 \\ {x}", Map.of("turma", "A$1\\"))).isEqualTo("A$1\\ $1 \\ {x}");
    }
}
