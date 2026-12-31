package br.com.ctcore.student;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.IOException;
import org.springframework.mock.web.MockHttpServletResponse;

/** RN-MAT-26 (#1270): os testes concluem como a tela, pedindo a prévia e confirmando a quantidade e o total que ela mostrou. */
public final class Confirmations {
    private static final ObjectMapper JSON = new ObjectMapper();

    private Confirmations() {}

    /** O pedido com o que a prévia anunciou; sem prévia (pedido que o servidor já recusa), vai zerado e a recusa dele continua valendo. */
    public static String body(String conclusion, MockHttpServletResponse preview) throws IOException {
        JsonNode forecast = preview.getStatus() == 200 ? JSON.readTree(preview.getContentAsString()).get("forecast") : null;
        ObjectNode body = (ObjectNode) JSON.readTree(conclusion);
        body.putObject("confirmedCharges").put("count", forecast == null ? 0 : forecast.get("count").asInt())
                .put("totalCents", forecast == null ? 0 : forecast.get("totalCents").asLong());
        return body.toString();
    }

    /** A conferência do lote do cadastro rápido: o mesmo pedido, sem gravar. */
    public static String dryRun(String batch) throws IOException {
        return ((ObjectNode) JSON.readTree(batch)).put("dryRun", true).toString();
    }

    /** O lote com a soma do que a conferência anunciou em cada linha. */
    public static String batch(String batch, MockHttpServletResponse check) throws IOException {
        int count = 0;
        long total = 0;
        if (check.getStatus() == 200) {
            for (JsonNode row : JSON.readTree(check.getContentAsString()).get("rows")) {
                count += row.path("forecast").path("count").asInt(0);
                total += row.path("forecast").path("totalCents").asLong(0);
            }
        }
        ObjectNode body = (ObjectNode) JSON.readTree(batch);
        body.putObject("confirmedCharges").put("count", count).put("totalCents", total);
        return body.toString();
    }

    /** O pedido da prévia de quem ainda não é aluno: o mesmo da conclusão, com o nascimento no lugar dos dados. */
    public static String newPreview(String conclusion) throws IOException {
        ObjectNode body = (ObjectNode) JSON.readTree(conclusion);
        JsonNode student = body.remove("student");
        if (student != null && student.hasNonNull("birthDate")) body.set("birthDate", student.get("birthDate"));
        return body.toString();
    }
}
