package br.com.ctcore.audit;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** CA8 (issue 114): toda ação que o back-end grava tem área. */
class AuditAreaTest {
    private static final Pattern DOTTED = Pattern.compile("\"([a-z][a-z_-]*)(?:\\.[a-z_-]+)+\"");
    /** Textos com ponto que não são ação (chaves de configuração, de e-mail e de campo, endereço, tabela, mensagens e nomes de arquivo); alias de SQL tem até 2 letras. */
    private static final Set<String> NOT_ACTIONS = Set.of("ctcore", "mail", "auth", "http", "guardians", "origin", "reminders", "remuneration",
            "administrator", "settings", "app", "spring", "host", "public", "ctcore_meta", "sms", "lesson-canceled", "class-changed", "class-closed",
            "meus-dados-ctcore", "dados-do-aluno-ctcore");

    @Test
    @DisplayName("CA8: prefixo de toda ação gravada pelo servidor está em uma área")
    void everyActionPrefixHasAnArea() throws IOException {
        Set<String> found = new TreeSet<>();
        try (Stream<Path> files = Files.walk(Path.of("src/main/java"))) {
            for (Path file : files.filter(f -> f.toString().endsWith(".java") && !f.endsWith("AuditArea.java")).toList()) {
                Matcher m = DOTTED.matcher(Files.readString(file));
                while (m.find()) if (m.group(1).length() > 2 && !NOT_ACTIONS.contains(m.group(1))) found.add(m.group(1));
            }
        }
        Set<String> known = new TreeSet<>();
        for (AuditArea area : AuditArea.values()) known.addAll(area.prefixes());
        assertThat(found).hasSizeGreaterThan(20);
        assertThat(known).containsAll(found);
    }

    @Test
    @DisplayName("D2: área por prefixo, com as ações de acesso do professor como exceção")
    void areas() {
        assertThat(AuditArea.of("student.created")).isEqualTo(AuditArea.STUDENTS);
        assertThat(AuditArea.of("image-use.granted")).isEqualTo(AuditArea.STUDENTS);
        assertThat(AuditArea.of("payment_attempt.approved")).isEqualTo(AuditArea.FINANCIAL);
        assertThat(AuditArea.of("teacher.updated")).isEqualTo(AuditArea.SETTINGS);
        assertThat(AuditArea.of("platform-document.accepted")).isEqualTo(AuditArea.SETTINGS);
        assertThat(AuditArea.of("teacher.access_granted")).isEqualTo(AuditArea.ACCESS);
    }
}
