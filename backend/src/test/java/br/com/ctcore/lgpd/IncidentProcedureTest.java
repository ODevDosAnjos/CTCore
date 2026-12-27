package br.com.ctcore.lgpd;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** RN-LGP-12: o procedimento de incidente existe, traz as seções e o prazo, e a especificação aponta para ele. */
class IncidentProcedureTest {
    static final String DOC = "docs/operacao/incidente-de-seguranca.md";

    @Test
    @DisplayName("CA11: o documento tem as quatro seções e o prazo de 24 horas, e a especificação cita o caminho")
    void documentExists() throws Exception {
        Path root = Path.of("..");
        String doc = Files.readString(root.resolve(DOC));
        assertThat(doc).contains("## Quem avisa", "## Quem recebe", "## Em quanto tempo", "## Passos", "24 horas");
        assertThat(Files.readString(root.resolve("docs/especificacao/03-auditoria-e-lgpd.md"))).contains(DOC);
    }
}
