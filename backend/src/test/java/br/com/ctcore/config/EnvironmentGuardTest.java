package br.com.ctcore.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.sql.SQLException;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.core.io.ClassPathResource;
import org.springframework.mock.env.MockEnvironment;

/** Issue 1195, CA12 to CA14: the real application.yml, with only the variables of each case. */
@ExtendWith(OutputCaptureExtension.class)
class EnvironmentGuardTest {
    private static final EnvironmentGuard.RoleCheck PLAIN = (url, user, password) -> false;
    /** Base64 de 32 letras "b": fictício, e diferente do valor do perfil local. */
    private static final String PAY_LINK_KEY = "YmJiYmJiYmJiYmJiYmJiYmJiYmJiYmJiYmJiYmJiYmI=";

    private static MockEnvironment nothingSet() throws Exception {
        MockEnvironment env = new MockEnvironment();
        for (var source : new YamlPropertySourceLoader().load("application", new ClassPathResource("application.yml"))) env.getPropertySources().addLast(source);
        return env;
    }

    private static MockEnvironment complete() throws Exception {
        return nothingSet().withProperty("DB_HOST", "db.ctcore.example").withProperty("DB_RUNTIME_USER", "app_role").withProperty("DB_RUNTIME_PASSWORD", "synthetic-app")
                .withProperty("DB_MIGRATION_USER", "owner_role").withProperty("DB_MIGRATION_PASSWORD", "synthetic-owner")
                .withProperty("APP_BASE_URL", "https://app.ctcore.example").withProperty("STORAGE_ENDPOINT", "https://files.ctcore.example")
                .withProperty("STORAGE_ACCESS_KEY", "synthetic-access").withProperty("STORAGE_SECRET_KEY", "synthetic-storage")
                .withProperty("TWO_FACTOR_ENCRYPTION_KEY", "synthetic-key").withProperty("PAYMENT_LINK_KEY", PAY_LINK_KEY);
    }

    @Test
    @DisplayName("CA12: com tudo definido, sobe")
    void completeStarts() throws Exception {
        MockEnvironment env = complete();
        assertThatCode(() -> EnvironmentGuard.check(env, PLAIN)).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("CA12: sem variável nenhuma, não sobe e lista todas de uma vez, sem abrir conexão")
    void nothingSetListsEverything() throws Exception {
        MockEnvironment env = nothingSet();
        assertThatThrownBy(() -> EnvironmentGuard.check(env, (url, user, password) -> {
            throw new AssertionError("não deveria conectar");
        })).isInstanceOf(IllegalStateException.class).hasMessageContainingAll("APP_BASE_URL", "DB_HOST", "DB_RUNTIME_PASSWORD", "DB_MIGRATION_PASSWORD",
                "STORAGE_ENDPOINT", "STORAGE_ACCESS_KEY", "STORAGE_SECRET_KEY", "TWO_FACTOR_ENCRYPTION_KEY", "PAYMENT_LINK_KEY");
    }

    @ParameterizedTest
    @CsvSource({
            "DB_HOST, localhost, DB_HOST", "DB_HOST, 127.0.0.1, DB_HOST", "DB_HOST, host.docker.internal, DB_HOST", "DB_HOST, '', DB_HOST",
            "DB_RUNTIME_USER, owner_role, DB_RUNTIME_USER", "DB_RUNTIME_USER, '', DB_RUNTIME_USER",
            "DB_RUNTIME_PASSWORD, ctcore_app_dev, DB_RUNTIME_PASSWORD", "DB_RUNTIME_PASSWORD, '', DB_RUNTIME_PASSWORD",
            "DB_MIGRATION_PASSWORD, ctcore_dev, DB_MIGRATION_PASSWORD", "DB_MIGRATION_PASSWORD, '', DB_MIGRATION_PASSWORD",
            "APP_BASE_URL, http://app.ctcore.example, APP_BASE_URL", "APP_BASE_URL, https://localhost:5173, APP_BASE_URL", "APP_BASE_URL, '', APP_BASE_URL",
            "APP_BASE_URL, https://endereço inválido, APP_BASE_URL",
            "STORAGE_ENDPOINT, http://localhost:8333, STORAGE_ENDPOINT", "STORAGE_ENDPOINT, http://[::1]:8333, STORAGE_ENDPOINT", "STORAGE_ENDPOINT, '', STORAGE_ENDPOINT",
            "STORAGE_ACCESS_KEY, dev, STORAGE_ACCESS_KEY", "STORAGE_SECRET_KEY, dev-secret, STORAGE_SECRET_KEY", "TWO_FACTOR_ENCRYPTION_KEY, '', TWO_FACTOR_ENCRYPTION_KEY",
            "PAYMENT_LINK_KEY, '', PAYMENT_LINK_KEY", "PAYMENT_LINK_KEY, YWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWE=, PAYMENT_LINK_KEY",
            "PAYMENT_LINK_KEY, YWJj, PAYMENT_LINK_KEY", "PAYMENT_LINK_KEY, não é base64, PAYMENT_LINK_KEY",
    })
    @DisplayName("CA12, CA14: cada valor de desenvolvimento, sozinho, impede a subida e cita só a própria variável")
    void eachProblemAlone(String variable, String value, String expected) throws Exception {
        MockEnvironment env = complete().withProperty(variable, value);
        assertThatThrownBy(() -> EnvironmentGuard.check(env, PLAIN)).isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("desenvolvimento: " + expected + ". Ver");
    }

    @Test
    @DisplayName("CA14: papel que ignora a RLS impede a subida; sem conexão, também, porque não dá para saber")
    void roleThatIgnoresRls() throws Exception {
        MockEnvironment env = complete();
        assertThatThrownBy(() -> EnvironmentGuard.check(env, (url, user, password) -> true)).isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("DB_RUNTIME_USER").hasMessageContaining("BYPASSRLS");
        assertThatThrownBy(() -> EnvironmentGuard.check(env, (url, user, password) -> {
            throw new SQLException("detalhe com db.ctcore.example");
        })).isInstanceOf(IllegalStateException.class).hasMessageContaining("a conexão falhou").hasMessageNotContaining("db.ctcore.example").hasNoCause();
    }

    @Test
    @DisplayName("CA13: com o seed de homologação, sobe e registra o erro só com os nomes, sem nenhum valor")
    void stagingOnlyLogs(CapturedOutput output) throws Exception {
        MockEnvironment env = complete().withProperty("CTCORE_SEED", "homologacao").withProperty("APP_BASE_URL", "http://app.ctcore.example")
                .withProperty("STORAGE_SECRET_KEY", "dev-secret");
        assertThatCode(() -> EnvironmentGuard.check(env, (url, user, password) -> true)).doesNotThrowAnyException();
        assertThat(output.getAll()).contains("APP_BASE_URL", "STORAGE_SECRET_KEY", "BYPASSRLS", "ERROR");
        for (String value : List.of("ctcore.example", "app_role", "owner_role", "synthetic", "dev-secret")) assertThat(output.getAll()).doesNotContain(value);
    }

    @Test
    @DisplayName("Issue 1290: a homologação sobe sem PAYMENT_LINK_KEY e registra o nome da variável")
    void stagingStartsWithoutThePayLinkKey(CapturedOutput output) throws Exception {
        MockEnvironment env = complete().withProperty("CTCORE_SEED", "homologacao").withProperty("PAYMENT_LINK_KEY", "");
        assertThatCode(() -> EnvironmentGuard.check(env, PLAIN)).doesNotThrowAnyException();
        assertThat(output.getAll()).contains("PAYMENT_LINK_KEY", "ERROR");
    }

    @Test
    @DisplayName("Issue 1290: o perfil local e os testes usam o mesmo valor fixo que a produção recusa")
    void localPayLinkKeyIsTheRefusedOne() throws Exception {
        for (String file : new String[] {"application-local.yml", "config/application.properties"}) {
            assertThat(new ClassPathResource(file).getContentAsString(java.nio.charset.StandardCharsets.UTF_8)).as(file)
                    .contains(EnvironmentGuard.LOCAL_PAYMENT_LINK_KEY);
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {"homologação", "staging", "true", "HOMOLOGACAO"})
    @DisplayName("CA12: só o valor exato do seed de homologação dispensa a recusa")
    void otherSeedValuesDoNotRelax(String seed) throws Exception {
        MockEnvironment env = nothingSet().withProperty("CTCORE_SEED", seed);
        assertThatThrownBy(() -> EnvironmentGuard.check(env, PLAIN)).isInstanceOf(IllegalStateException.class);
    }

    @Test
    @DisplayName("Perfil local: não confere nada")
    void localProfile() throws Exception {
        MockEnvironment env = nothingSet();
        env.setActiveProfiles("local");
        assertThatCode(() -> EnvironmentGuard.check(env, (url, user, password) -> true)).doesNotThrowAnyException();
    }
}
