package br.com.ctcore.db;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;

/**
 * Uma restrição de lista é recriada inteira a cada valor novo. Migrações de itens paralelos podem recriar a mesma e apagar o valor uma da outra, então a última
 * recriação tem de conter tudo o que a anterior tinha.
 */
class CheckListGrowthTest {
    @ParameterizedTest
    @CsvSource({"enrollment_modality, status", "email_message, template", "portal_notice, type", "notification, type"})
    @DisplayName("a última recriação da lista não perde nenhum valor da anterior")
    void keepsEveryValue(String table, String column) throws IOException {
        var files = Arrays.stream(new PathMatchingResourcePatternResolver().getResources("classpath:db/migration/V*.sql"))
                .sorted((a, b) -> Integer.compare(version(a.getFilename()), version(b.getFilename()))).toList();
        // A lista nasce na criação da tabela e depois é recriada com o nome que o banco deu a ela.
        String values = column + "\\s+in\\s*\\(([^)]*)\\)";
        Pattern definition = Pattern.compile("(?:add constraint " + table + "_" + column + "_check\\s+check\\s*\\(\\s*"
                + "|create table " + table + "\\s*\\((?:(?!\\n\\);).)*?\\bcheck\\s*\\(\\s*(?=" + column + "\\s+in))" + values, Pattern.DOTALL);
        List<Set<String>> lists = new ArrayList<>();
        for (var file : files) {
            Matcher found = definition.matcher(file.getContentAsString(StandardCharsets.UTF_8));
            while (found.find()) {
                Set<String> names = new LinkedHashSet<>();
                Matcher quoted = Pattern.compile("'([A-Z_]+)'").matcher(found.group(1));
                while (quoted.find()) names.add(quoted.group(1));
                lists.add(names);
            }
        }

        assertThat(lists).hasSizeGreaterThanOrEqualTo(2);
        assertThat(lists.get(lists.size() - 1)).containsAll(lists.get(lists.size() - 2));
    }

    private static int version(String name) {
        return Integer.parseInt(name.substring(1, name.indexOf("__")));
    }
}
