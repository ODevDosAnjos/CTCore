package br.com.ctcore.db;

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

/** RN-ORG-02 (#1196): toda tabela com organização tem a política do banco ativa e forçada; as exceções são só as da especificação. */
class OrganizationScopeCatalogIT extends PostgresIT {

    @Test
    @DisplayName("RN-ORG-02: CA9: só signup e suggestion têm organization_id sem RLS, e só admin_seat_log não a força ao dono")
    void everyOrganizationTableIsProtected() {
        assertThat(organizationTables("not c.relrowsecurity")).containsExactly("signup", "suggestion");
        // Quem grava é um gatilho do dono e o papel da aplicação só lê, pela política (V93, #127).
        assertThat(organizationTables("c.relrowsecurity and not c.relforcerowsecurity")).containsExactly("admin_seat_log");
    }

    private static List<String> organizationTables(String filter) {
        return adminJdbc().queryForList("select c.relname from pg_class c join pg_attribute a on a.attrelid = c.oid "
                + "where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and a.attname = 'organization_id' and not a.attisdropped and "
                + filter + " order by 1", String.class);
    }

    @Test
    @DisplayName("RN-ORG-02: CA9: nenhuma política libera linha porque o contexto está vazio")
    void noPolicyOpensWithoutContext() {
        List<String> open = adminJdbc().queryForList("select tablename || '.' || policyname from pg_policies where schemaname = 'public' "
                + "and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~* $$current_setting\\('app\\.[a-z_]+'::text, true\\)(, ''::text\\))? is null$$ order by 1",
                String.class);
        assertThat(open).isEmpty();
        assertThat(adminJdbc().queryForList("select tablename || '.' || policyname from pg_policies p where schemaname = 'public' and qual = 'true' and exists "
                + "(select 1 from pg_class c join pg_attribute a on a.attrelid = c.oid where c.relnamespace = 'public'::regnamespace "
                + "and c.relname = p.tablename and a.attname = 'organization_id') "
                + "and roles && array['public', 'ctcore_app']::name[] order by 1", String.class)).isEmpty();
    }

    @Test
    @DisplayName("RF-AJU-06 (D2): só as sugestões da gestão e do painel leem ou gravam a tabela suggestion, que não tem RLS")
    void suggestionHasTwoReaders() throws IOException {
        Pattern sql = Pattern.compile("(?i)\\b(from|into|update|join)\\s+suggestion\\b");
        try (Stream<Path> files = Files.walk(Path.of("src/main/java"))) {
            assertThat(files.filter(p -> p.toString().endsWith(".java")).filter(p -> sql.matcher(read(p)).find()).map(p -> p.getFileName().toString()))
                    .containsExactlyInAnyOrder("Suggestions.java", "PlatformSuggestions.java");
        }
    }

    private static String read(Path p) {
        try {
            return Files.readString(p);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
