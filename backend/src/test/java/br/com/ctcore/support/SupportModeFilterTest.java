package br.com.ctcore.support;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.dataformat.yaml.YAMLMapper;
import java.io.File;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class SupportModeFilterTest {

    @Test
    @DisplayName("RN-PNL-03, issue 133 CA9: do contrato, só estas operações são sempre recusadas ao suporte")
    void forbiddenOperationsOfTheContract() throws Exception {
        List<String> refused = new ArrayList<>();
        new YAMLMapper().readTree(new File("../docs/openapi.yaml")).get("paths").properties().forEach(path -> {
            String url = "/api/v1" + path.getKey().replaceAll("\\{[^}]+}", "x");
            path.getValue().fieldNames().forEachRemaining(op -> {
                String method = op.toUpperCase(Locale.ROOT);
                if (!SupportModeFilter.outside(url) && List.of("GET", "POST", "PUT", "PATCH", "DELETE").contains(method)
                        && SupportModeFilter.forbidden(method, url)) {
                    refused.add(method + " " + path.getKey());
                }
            });
        });
        assertThat(refused).containsExactlyInAnyOrder(
                "POST /support-access", "POST /support-access/{id}/end", "POST /support-tickets",
                "PUT /subscription/billing", "POST /subscription/cancel", "POST /subscription/invoices/{id}/payments",
                "POST /organization/platform-terms", "POST /organization/coordination-transfer",
                "DELETE /payment-accounts/{id}/connection", "POST /units/{id}/deactivation", "POST /students/{id}/anonymization",
                "POST /users/coordinator-appointment", "PUT /notifications/preferences", "POST /notifications/read-all", "POST /notifications/{id}/read",
                "GET /audit/export", "GET /students/{id}/data-export");
    }

    @Test
    @DisplayName("RN-PNL-03, issue 133 CA6: o motivo vem codificado como em URL, de 3 a 500 caracteres")
    void reason() {
        assertThat(SupportModeFilter.reason(URLEncoder.encode("  correção + ajuste  ", StandardCharsets.UTF_8))).isEqualTo("correção + ajuste");
        assertThat(SupportModeFilter.reason("abc")).isEqualTo("abc");
        assertThat(SupportModeFilter.reason("a".repeat(500))).hasSize(500);
        for (String bad : new String[] {null, "", "ab", "%20%20ab%20", "a".repeat(501), "%zz-inválido"}) {
            assertThat(SupportModeFilter.reason(bad)).as(bad).isNull();
        }
    }
}
