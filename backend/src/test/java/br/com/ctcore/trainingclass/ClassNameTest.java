package br.com.ctcore.trainingclass;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** RN-TUR-01: o nome gerado no servidor, pelos mesmos casos que o front lê (`classText.test.ts`). */
class ClassNameTest {
    private record Case(String about, String modality, String ageRange, String style, String level, List<TrainingClasses.Slot> schedule,
            String name) {}

    @Test
    @DisplayName("RN-TUR-01 (#1317): modalidade, faixa, estilo, nível ou público e dias com o horário, cada parte só quando houver")
    void sharedCases() throws IOException {
        List<Case> cases;
        try (InputStream in = getClass().getResourceAsStream("/class-names.json")) {
            cases = new ObjectMapper().readValue(in, new TypeReference<List<Case>>() {});
        }
        assertThat(cases).hasSizeGreaterThanOrEqualTo(3);
        for (Case c : cases) {
            assertThat(TrainingClasses.className(c.modality(), c.ageRange(), c.style(), c.level(), c.schedule())).as(c.about()).isEqualTo(c.name());
        }
    }
}
