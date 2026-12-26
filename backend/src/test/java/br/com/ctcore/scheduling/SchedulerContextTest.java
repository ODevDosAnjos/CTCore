package br.com.ctcore.scheduling;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** #590: o contexto em cache com o agendador ligado segue rodando tarefas sobre o banco dos ITs seguintes. */
class SchedulerContextTest {

    static final Pattern DIRTIES = Pattern.compile("(?m)^@([\\w.]+\\.)?DirtiesContext\\b");

    @Test
    @DisplayName("CA2: arquivo de teste que liga o agendador fecha o contexto com @DirtiesContext")
    void enabledSchedulerClosesContext() throws IOException {
        try (Stream<Path> files = Files.walk(Path.of("src", "test", "java"))) {
            List<String> offenders = files
                    .filter(p -> p.toString().endsWith(".java") && !p.endsWith("SchedulerContextTest.java"))
                    .filter(SchedulerContextTest::leaksScheduler)
                    .map(p -> p.getFileName().toString())
                    .sorted()
                    .toList();
            assertThat(offenders).as("ligam o agendador sem @DirtiesContext").isEmpty();
        }
    }

    private static boolean leaksScheduler(Path file) {
        try {
            String source = Files.readString(file);
            return source.contains("ctcore.scheduler.enabled=true") && !DIRTIES.matcher(source).find();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
