package br.com.ctcore.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** #1196: data recebida só vira data por {@code Dates}, que recusa o que o banco não sabe calcular. */
class DatesSourceTest {
    /** Leem data que o próprio sistema gravou, não a entrada. */
    private static final Map<String, Integer> OWN_DATA = Map.of("Agenda.java", 3, "LessonWrite.java", 2, "PlatformOrganizations.java", 2);

    @Test
    @DisplayName("#1196 R4: nenhuma classe converte texto em data por conta própria nem recebe data solta na URL")
    void onlyDatesParses() throws IOException {
        assertThat(count("\\b(LocalDate|OffsetDateTime|YearMonth|Instant|LocalDateTime|ZonedDateTime)(\\.|::)parse\\b", "Dates.java")).isEqualTo(OWN_DATA);
        // O único parâmetro tipado (week) confere o intervalo na própria rota.
        assertThat(count("@DateTimeFormat", "")).isEqualTo(Map.of("PortalStudentController.java", 1));
    }

    private static Map<String, Integer> count(String regex, String except) throws IOException {
        Pattern pattern = Pattern.compile(regex);
        Map<String, Integer> found = new TreeMap<>();
        List<Path> files;
        try (Stream<Path> all = Files.walk(Path.of("src/main/java"))) {
            files = all.filter(p -> p.toString().endsWith(".java") && !p.getFileName().toString().equals(except)).toList();
        }
        for (Path file : files) {
            int n = (int) pattern.matcher(Files.readString(file)).results().count();
            if (n > 0) found.merge(file.getFileName().toString(), n, Integer::sum);
        }
        return found;
    }
}
