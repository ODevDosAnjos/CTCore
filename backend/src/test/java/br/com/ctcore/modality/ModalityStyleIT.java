package br.com.ctcore.modality;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.db.PostgresIT;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;

/** RN-MOD-05 (#1317): a lista de estilos de cada modalidade, gravada pela migração. */
class ModalityStyleIT extends PostgresIT {
    private final JdbcTemplate admin = adminJdbc();

    @AfterEach
    void clean() {
        truncateAll();
        admin.update("delete from modality where name = 'Sambo'");
    }

    @Test
    @DisplayName("RN-MOD-05: cada modalidade tem a lista da issue, em ordem; as demais não têm estilo")
    void list() {
        Map<String, String> styles = new LinkedHashMap<>();
        admin.query("select m.name, string_agg(s.name, ', ' order by s.position) from modality_style s join modality m on m.id = s.modality_id group by m.name",
                rs -> {
                    styles.put(rs.getString(1), rs.getString(2));
                });
        assertThat(styles).containsOnly(
                Map.entry("Jiu-Jitsu", "Gi, No-Gi"),
                Map.entry("Karatê", "Shotokan, Goju-ryu, Shito-ryu, Wado-ryu, Kyokushin"),
                Map.entry("Taekwondo", "WT, ITF"),
                Map.entry("Kickboxing", "K-1, Low Kick, Full Contact, Light Contact, Kick Light, Point Fighting, Formas Musicais"),
                Map.entry("Wrestling", "Estilo Livre, Greco-Romana"),
                Map.entry("Capoeira", "Angola, Regional, Contemporânea"),
                Map.entry("Boxe", "Olímpico, Profissional"),
                Map.entry("Kung Fu", "Shaolin do Norte, Wing Chun, Louva-a-Deus, Hung Gar, Tai Chi, Sanda"));
    }

    @Test
    @DisplayName("RN-MOD-05: o banco recusa estilo de outra modalidade e nível fora da lista")
    void databaseRefusesForeignStyle() {
        UUID org = UUID.randomUUID(), unit = UUID.randomUUID(), teacher = UUID.randomUUID();
        admin.update("insert into organization (id, name) values (?, 'Academia Fictícia')", org);
        admin.update("insert into unit (id, organization_id, name, short_name) values (?, ?, 'Unidade', ?)", unit, org, "u-" + unit);
        admin.update("insert into teacher (id, organization_id, name, name_key) values (?, ?, 'Prof', 'prof')", teacher, org);
        UUID jiuJitsu = klass(org, unit, teacher, "Jiu-Jitsu", "GI");
        UUID judo = klass(org, unit, teacher, "Judô", null);
        for (String bad : new String[] {"style = 'GI'", "style = 'OLYMPIC'", "level = 'KIDS'"}) {
            assertThatThrownBy(() -> admin.update("update training_class set " + bad + " where id = ?", judo)).as(bad).isInstanceOf(DataIntegrityViolationException.class);
        }
        assertThatThrownBy(() -> admin.update("update training_class set style = 'SANDA' where id = ?", jiuJitsu)).isInstanceOf(DataIntegrityViolationException.class);
    }

    private UUID klass(UUID org, UUID unit, UUID teacher, String modality, String style) {
        UUID id = UUID.randomUUID();
        admin.update("insert into training_class (id, organization_id, unit_id, name, name_key, modality_id, head_teacher_id, style) "
                + "values (?, ?, ?, ?, ?, (select id from modality where name = ?), ?, ?)", id, org, unit, "T" + id, "t" + id, modality, teacher, style);
        return id;
    }

    @Test
    @DisplayName("RN-MOD-05: a aplicação só lê a lista; modalidade nova no catálogo nasce sem estilos")
    void readOnlyAndEmptyForNewModality() throws Exception {
        try (Connection app = DriverManager.getConnection(POSTGRES.getJdbcUrl(), "ctcore_app", "synthetic_runtime"); Statement sql = app.createStatement()) {
            assertThat(sql.executeQuery("select 1 from modality_style").next()).isTrue();
            for (String denied : new String[] {"update modality_style set name = 'x'", "delete from modality_style",
                    "insert into modality_style (modality_id, code, name, position) select id, 'X', 'x', 1 from modality limit 1"}) {
                assertThatThrownBy(() -> sql.executeUpdate(denied)).hasMessageContaining("permission denied");
            }
            sql.executeUpdate("insert into modality (name) values ('Sambo')");
        }
        assertThat(admin.queryForObject("select count(*) from modality_style s join modality m on m.id = s.modality_id where m.name = 'Sambo'", Integer.class)).isZero();
    }
}
