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

    /** O pedido da prévia de quem ainda não é aluno: o mesmo da conclusão, com o nascimento no lugar dos dados. */
    public static String newPreview(String conclusion) throws IOException {
        ObjectNode body = (ObjectNode) JSON.readTree(conclusion);
        JsonNode student = body.remove("student");
        if (student != null && student.hasNonNull("birthDate")) body.set("birthDate", student.get("birthDate"));
        return body.toString();
    }
}
