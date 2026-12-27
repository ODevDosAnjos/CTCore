package br.com.ctcore.identity;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;

/** RF-PNL-04 (R12, RN-PNL-07): ligar e desligar recurso do catálogo pela plataforma (CA12). */
@Import({AuthBase.Config.class})
class PlatformFeaturesIT extends PlatformActionsBase {
    private String features(UUID org, jakarta.servlet.http.Cookie owner) throws Exception {
        var d = body(call(HttpMethod.GET, url(org, ""), null, owner));
        return d.path("features").toString() + d.path("featureCatalog").toString();
    }

    @Test
    @DisplayName("CA12: liga só para a organização A, idempotente (sem auditoria nova), desliga; chave fora do catálogo 404, mal formada 400")
    void toggle() throws Exception {
        var owner = staff("OWNER");
        UUID a = subscribed("Alfa"), b = subscribed("Beta");
        admin.update("insert into platform_feature (feature_key) values ('feature-x')");
        assertThat(features(a, owner)).isEqualTo("[][\"feature-x\"]");

        assertThat(call(HttpMethod.PUT, url(a, "/features/feature-x"), Map.of("enabled", true), owner).getResponse().getStatus()).isEqualTo(204);
        assertThat(features(a, owner)).isEqualTo("[\"feature-x\"][\"feature-x\"]");
        assertThat(features(b, owner)).isEqualTo("[][\"feature-x\"]");
        assertThat(audits(a, "organization.feature_changed")).isEqualTo(1);
        assertThat(auditActor(a, "organization.feature_changed")).isEqualTo("PLATFORM_OWNER");
        assertThat(audits(b, "organization.feature_changed")).isZero();

        assertThat(call(HttpMethod.PUT, url(a, "/features/feature-x"), Map.of("enabled", true), owner).getResponse().getStatus()).isEqualTo(204);
        assertThat(audits(a, "organization.feature_changed")).isEqualTo(1);

        assertThat(call(HttpMethod.PUT, url(a, "/features/feature-x"), Map.of("enabled", false), owner).getResponse().getStatus()).isEqualTo(204);
        assertThat(features(a, owner)).isEqualTo("[][\"feature-x\"]");
        assertThat(audits(a, "organization.feature_changed")).isEqualTo(2);

        assertThat(call(HttpMethod.PUT, url(a, "/features/outro"), Map.of("enabled", true), owner).getResponse().getStatus()).isEqualTo(404);
        assertThat(call(HttpMethod.PUT, url(a, "/features/Chave_Ruim"), Map.of("enabled", true), owner).getResponse().getStatus()).isEqualTo(400);
        assertThat(call(HttpMethod.PUT, url(a, "/features/feature-x"), Map.of(), owner).getResponse().getStatus()).isEqualTo(400);
    }
}
