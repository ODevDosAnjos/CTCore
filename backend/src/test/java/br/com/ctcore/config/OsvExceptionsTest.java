package br.com.ctcore.config;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** RNF-35, #1202: as exceções do Spring em osv-scanner.toml valem enquanto o código não usa o recurso afetado. Sai junto com elas na #1233. */
class OsvExceptionsTest {
    private static final String HOW = "osv-scanner.toml ignora falhas do Spring porque este recurso não é usado (#1202). "
            + "Antes de usá-lo, veja a exceção correspondente: sem a correção do Boot 4 (#1233), a falha passa a nos atingir.";
    private static final Pattern AFFECTED = Pattern.compile("\\b(EndpointRequest|PathRequest|XsltView\\w*|FragmentsRendering|SseEmitter|ServerSentEvent"
            + "|RouterFunctions?|ServerResponse|ModelAttribute|InitBinder|\\w*DataBinder|BeanWrapper\\w*|DirectFieldAccessor|AutoPopulatingList|LazyList)\\b"
            + "|TEXT_EVENT_STREAM|text/event-stream");
    private static final Pattern AFFECTED_DEPENDENCY = Pattern.compile("(?i)<artifactId>[^<]*(webflux|jetty)[^<]*</artifactId>");

    @Test
    @DisplayName("RNF-35: CA5: o código não usa os recursos do Spring com falha ignorada no OSV")
    void sourcesDoNotUseThem() throws IOException {
        List<String> found = new ArrayList<>();
        try (Stream<Path> files = Files.walk(Path.of("src/main/java"))) {
            for (Path file : files.filter(f -> f.toString().endsWith(".java")).sorted().toList()) {
                AFFECTED.matcher(Files.readString(file)).results().forEach(m -> found.add(file.getFileName() + ": " + m.group()));
            }
        }
        assertThat(found).as(HOW).isEmpty();
    }

    @Test
    @DisplayName("RNF-35: CA5: o pom.xml não traz WebFlux nem Jetty")
    void pomDoesNotBringThem() throws IOException {
        assertThat(AFFECTED_DEPENDENCY.matcher(Files.readString(Path.of("pom.xml"))).results().map(m -> m.group()).toList()).as(HOW).isEmpty();
    }
}
